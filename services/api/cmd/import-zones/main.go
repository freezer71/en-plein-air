// Commande d'import des zones réglementaires bivouac : périmètres des
// espaces protégés français (cœurs de parcs nationaux, réserves naturelles,
// réserves biologiques, réserves de chasse, arrêtés de protection de
// biotope) depuis le WFS public de la Géoplateforme IGN (couches
// PatriNat/INPN), classés par internal/zones (règles curées des parcs).
//
// Idempotente : upsert par (id_mnhn, type) + purge des zones disparues,
// couche par couche, uniquement quand le fetch amont a réussi. Une couche en
// échec est journalisée et sautée — l'existant est conservé.
//
//	DATABASE_URL=postgres://... go run ./cmd/import-zones
//	go run ./cmd/import-zones -liste-parcs   # dry-run : vérifie la curation
//
// L'outre-mer et les zones marines sont volontairement conservés : trois
// parcs nationaux sur onze sont ultramarins, et une zone marine ne croisera
// jamais un sentier (ST_Intersects neutre) tout en restant utile sur la
// carte du littoral. La colonne marin permettra de filtrer sans ré-import.
package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"enpleinair/api/internal/zones"
)

// couche décrit une couche WFS à importer et son type de zone cible. Les
// parcs nationaux sont un cas à part : une seule couche amont, deux types
// selon l'attribut zone (« Cœur » / « Adhesion »).
type couche struct {
	TypeName string
	Type     zones.TypeZone
}

const couchePN = "patrinat_pn:parc_national"

var couches = []couche{
	{TypeName: "patrinat_rnn:rnn", Type: zones.TypeRNN},
	{TypeName: "patrinat_rnr:rnr", Type: zones.TypeRNR},
	{TypeName: "patrinat_rnc:pnm", Type: zones.TypeRNC},
	{TypeName: "patrinat_rb:reserve_biologique", Type: zones.TypeRB},
	{TypeName: "patrinat_rncfs:rncfs", Type: zones.TypeRNCFS},
	{TypeName: "patrinat_apb:apb", Type: zones.TypeAPB},
}

func main() {
	listeParcs := flag.Bool("liste-parcs", false,
		"liste les parcs nationaux du WFS et leur appariement à la curation, sans écrire en base")
	flag.Parse()

	ctx := context.Background()
	fetcher := &zones.Geoplateforme{BaseURL: os.Getenv("EPA_ZONES_WFS_URL")}

	if *listeParcs {
		if err := afficheParcs(ctx, fetcher); err != nil {
			log.Fatalf("liste-parcs : %v", err)
		}
		return
	}

	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		log.Fatal("DATABASE_URL est requise")
	}
	pool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		log.Fatalf("connexion : %v", err)
	}
	defer pool.Close()
	store := zones.NewPgStore(pool)

	debut := time.Now()
	echecs := 0

	// Parcs nationaux d'abord : c'est la couche curée, celle qu'on veut voir
	// échouer bruyamment si l'amont change de forme.
	if err := importeParcs(ctx, fetcher, store); err != nil {
		echecs++
		log.Printf("ÉCHEC %s : %v (zones existantes conservées)", couchePN, err)
	}

	for _, c := range couches {
		if err := importeCouche(ctx, fetcher, store, c); err != nil {
			echecs++
			log.Printf("ÉCHEC %s : %v (zones existantes conservées)", c.TypeName, err)
		}
		// Politesse : une pause entre deux couches du même service public.
		time.Sleep(1 * time.Second)
	}

	log.Printf("import terminé en %s (%d couche(s) en échec)", time.Since(debut).Round(time.Second), echecs)
	if echecs > 0 {
		os.Exit(1)
	}
}

// importeParcs splitte la couche des parcs nationaux entre cœurs et aires
// d'adhésion, chacun remplacé sous son propre type.
func importeParcs(ctx context.Context, fetcher zones.Fetcher, store *zones.PgStore) error {
	features, err := fetcher.FetchLayer(ctx, couchePN)
	if err != nil {
		return err
	}
	var coeurs, adhesions []zones.ZoneUpsert
	for _, f := range features {
		t := zones.TypePNAdhesion
		if estCoeur(f.ZonePN) {
			t = zones.TypePNCoeur
		}
		z, apparie := classe(f, t)
		if !apparie {
			log.Printf("ATTENTION : parc %q (%s) absent de la curation — statut conservateur %q",
				f.NomSite, f.IDMnhn, z.Statut)
		}
		if t == zones.TypePNCoeur {
			coeurs = append(coeurs, z)
		} else {
			adhesions = append(adhesions, z)
		}
	}
	for t, zs := range map[zones.TypeZone][]zones.ZoneUpsert{
		zones.TypePNCoeur: coeurs, zones.TypePNAdhesion: adhesions,
	} {
		up, del, err := store.ReplaceLayer(ctx, t, zs)
		if err != nil {
			return err
		}
		log.Printf("%s : %d zone(s) amont, %d upsert(s), %d supprimée(s)", t, len(zs), up, del)
	}
	return nil
}

func importeCouche(ctx context.Context, fetcher zones.Fetcher, store *zones.PgStore, c couche) error {
	features, err := fetcher.FetchLayer(ctx, c.TypeName)
	if err != nil {
		return err
	}
	zs := make([]zones.ZoneUpsert, 0, len(features))
	for _, f := range features {
		z, _ := classe(f, c.Type)
		zs = append(zs, z)
	}
	up, del, err := store.ReplaceLayer(ctx, c.Type, zs)
	if err != nil {
		return err
	}
	log.Printf("%s : %d zone(s) amont, %d upsert(s), %d supprimée(s)", c.Type, len(zs), up, del)
	return nil
}

// classe applique la règle curée ou par défaut à une entité amont.
func classe(f zones.Feature, t zones.TypeZone) (zones.ZoneUpsert, bool) {
	regle, apparie := zones.RegleFor(t, f.IDMnhn, f.NomSite)
	return zones.ZoneUpsert{
		IDMnhn:        f.IDMnhn,
		Type:          t,
		Statut:        regle.Statut,
		NomSite:       f.NomSite,
		Regle:         regle.Resume,
		URLOfficielle: regle.URL,
		URLFiche:      f.URLFiche,
		Operateur:     f.Operateur,
		Marin:         f.Marin,
		Geometry:      f.Geometry,
	}, apparie
}

// estCoeur tolère les variations d'accents/casse de l'attribut amont
// (« Cœur » aujourd'hui, sait-on jamais demain).
func estCoeur(zone string) bool {
	z := strings.ToLower(zone)
	return strings.Contains(z, "cœur") || strings.Contains(z, "coeur")
}

func afficheParcs(ctx context.Context, fetcher zones.Fetcher) error {
	features, err := fetcher.FetchLayer(ctx, couchePN)
	if err != nil {
		return err
	}
	for _, f := range features {
		t := zones.TypePNAdhesion
		if estCoeur(f.ZonePN) {
			t = zones.TypePNCoeur
		}
		regle, apparie := zones.RegleFor(t, f.IDMnhn, f.NomSite)
		etat := "OK  "
		if !apparie {
			etat = "SANS CURATION"
		}
		fmt.Printf("%s  %-11s %-12s %-9s %s\n", etat, f.IDMnhn, t, regle.Statut, f.NomSite)
	}
	fmt.Printf("%d entité(s)\n", len(features))
	return nil
}
