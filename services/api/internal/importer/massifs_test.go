package importer

import "testing"

func TestAlignedTilesCouvreLaBBox(t *testing.T) {
	// Tuiles alignées sur la grille 0,5° : une bbox 45.1..45.9 / 5.1..5.9
	// est couverte par 4 tuiles partant de 45.0/5.0.
	tiles := AlignedTiles(BBox{MinLat: 45.1, MinLng: 5.1, MaxLat: 45.9, MaxLng: 5.9}, 0.5)
	if len(tiles) != 4 {
		t.Fatalf("len = %d, attendu 4 : %v", len(tiles), tiles)
	}
	if tiles[0].MinLat != 45.0 || tiles[0].MinLng != 5.0 {
		t.Fatalf("première tuile = %+v, attendu coin 45.0/5.0", tiles[0])
	}
}

func TestAlignedTilesLongitudesNegatives(t *testing.T) {
	// Pyrénées : lng négatives, l'alignement doit arrondir vers le bas (-2.0).
	tiles := AlignedTiles(BBox{MinLat: 42.2, MinLng: -1.9, MaxLat: 42.4, MaxLng: -1.6}, 0.5)
	if len(tiles) != 1 {
		t.Fatalf("len = %d, attendu 1 : %v", len(tiles), tiles)
	}
	if tiles[0].MinLng != -2.0 {
		t.Fatalf("MinLng = %v, attendu -2.0", tiles[0].MinLng)
	}
}

func TestParseMassifs(t *testing.T) {
	all, err := ParseMassifs("")
	if err != nil || len(all) != 6 {
		t.Fatalf("défaut = %d massifs (err %v), attendu 6", len(all), err)
	}
	two, err := ParseMassifs("vosges, jura")
	if err != nil || len(two) != 2 || two[0].Key != "vosges" {
		t.Fatalf("vosges,jura = %v (err %v)", two, err)
	}
	if _, err := ParseMassifs("atlantide"); err == nil {
		t.Fatal("massif inconnu : erreur attendue")
	}
}
