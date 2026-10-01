package geocode

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"time"
)

// DefaultCommunesWFSURL est le WFS Géoplateforme (couche ADMIN EXPRESS).
const DefaultCommunesWFSURL = "https://data.geopf.fr/wfs/ows"

// Commune est la commune française qui contient un point.
type Commune struct {
	Name            string
	DepartementCode string
}

// CommuneAt renvoie la commune dont le contour (ADMIN EXPRESS, IGN) contient
// le point ; nil, nil hors de France (TMB côté Italie ou Suisse). Le contour
// exact est requis : le géocodage inverse (adresse ou parcelle la plus
// proche) se trompe en forêt et en montagne, où les repères sont à des
// centaines de mètres.
func (f *IGN) CommuneAt(ctx context.Context, lat, lng float64) (*Commune, error) {
	base := f.CommunesWFSURL
	if base == "" {
		base = DefaultCommunesWFSURL
	}
	client := f.Client
	if client == nil {
		client = &http.Client{Timeout: 5 * time.Second}
	}
	// WFS 2.0 en EPSG:4326 : ordre des axes lat, lng. FormatFloat 'f' : jamais
	// de notation exponentielle (lng ≈ 0 sur le méridien de Greenwich).
	params := url.Values{
		"SERVICE":      {"WFS"},
		"VERSION":      {"2.0.0"},
		"REQUEST":      {"GetFeature"},
		"TYPENAMES":    {"ADMINEXPRESS-COG.LATEST:commune"},
		"OUTPUTFORMAT": {"application/json"},
		"PROPERTYNAME": {"nom_officiel,code_insee_du_departement"},
		"COUNT":        {"1"},
		"CQL_FILTER": {fmt.Sprintf("INTERSECTS(geometrie,POINT(%s %s))",
			strconv.FormatFloat(lat, 'f', -1, 64), strconv.FormatFloat(lng, 'f', -1, 64))},
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, base+"?"+params.Encode(), nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "EnPleinAir-api/0.1 (geocodage)")
	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("géoplateforme injoignable : %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 200))
		return nil, fmt.Errorf("géoplateforme : statut %d : %s", resp.StatusCode, body)
	}
	var out struct {
		Features []struct {
			Properties struct {
				Name            string `json:"nom_officiel"`
				DepartementCode string `json:"code_insee_du_departement"`
			} `json:"properties"`
		} `json:"features"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return nil, fmt.Errorf("géoplateforme : réponse illisible : %w", err)
	}
	if len(out.Features) == 0 || out.Features[0].Properties.Name == "" {
		return nil, nil
	}
	p := out.Features[0].Properties
	return &Commune{Name: p.Name, DepartementCode: p.DepartementCode}, nil
}

// DepartementName renvoie le nom d'un département à partir de son code
// (« 74 » → « Haute-Savoie ») ; chaîne vide si inconnu.
func DepartementName(code string) string { return departements[code] }

var departements = map[string]string{
	"01": "Ain", "02": "Aisne", "03": "Allier", "04": "Alpes-de-Haute-Provence",
	"05": "Hautes-Alpes", "06": "Alpes-Maritimes", "07": "Ardèche", "08": "Ardennes",
	"09": "Ariège", "10": "Aube", "11": "Aude", "12": "Aveyron",
	"13": "Bouches-du-Rhône", "14": "Calvados", "15": "Cantal", "16": "Charente",
	"17": "Charente-Maritime", "18": "Cher", "19": "Corrèze", "2A": "Corse-du-Sud",
	"2B": "Haute-Corse", "21": "Côte-d'Or", "22": "Côtes-d'Armor", "23": "Creuse",
	"24": "Dordogne", "25": "Doubs", "26": "Drôme", "27": "Eure",
	"28": "Eure-et-Loir", "29": "Finistère", "30": "Gard", "31": "Haute-Garonne",
	"32": "Gers", "33": "Gironde", "34": "Hérault", "35": "Ille-et-Vilaine",
	"36": "Indre", "37": "Indre-et-Loire", "38": "Isère", "39": "Jura",
	"40": "Landes", "41": "Loir-et-Cher", "42": "Loire", "43": "Haute-Loire",
	"44": "Loire-Atlantique", "45": "Loiret", "46": "Lot", "47": "Lot-et-Garonne",
	"48": "Lozère", "49": "Maine-et-Loire", "50": "Manche", "51": "Marne",
	"52": "Haute-Marne", "53": "Mayenne", "54": "Meurthe-et-Moselle", "55": "Meuse",
	"56": "Morbihan", "57": "Moselle", "58": "Nièvre", "59": "Nord",
	"60": "Oise", "61": "Orne", "62": "Pas-de-Calais", "63": "Puy-de-Dôme",
	"64": "Pyrénées-Atlantiques", "65": "Hautes-Pyrénées", "66": "Pyrénées-Orientales", "67": "Bas-Rhin",
	"68": "Haut-Rhin", "69": "Rhône", "70": "Haute-Saône", "71": "Saône-et-Loire",
	"72": "Sarthe", "73": "Savoie", "74": "Haute-Savoie", "75": "Paris",
	"76": "Seine-Maritime", "77": "Seine-et-Marne", "78": "Yvelines", "79": "Deux-Sèvres",
	"80": "Somme", "81": "Tarn", "82": "Tarn-et-Garonne", "83": "Var",
	"84": "Vaucluse", "85": "Vendée", "86": "Vienne", "87": "Haute-Vienne",
	"88": "Vosges", "89": "Yonne", "90": "Territoire de Belfort", "91": "Essonne",
	"92": "Hauts-de-Seine", "93": "Seine-Saint-Denis", "94": "Val-de-Marne", "95": "Val-d'Oise",
	"971": "Guadeloupe", "972": "Martinique", "973": "Guyane", "974": "La Réunion",
	"976": "Mayotte",
}
