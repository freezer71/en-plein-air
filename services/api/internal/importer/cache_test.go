package importer

import "testing"

func TestCacheAllerRetour(t *testing.T) {
	c := &Cache{Dir: t.TempDir()}
	in := map[string]int{"a": 1}
	if err := c.Put("tuiles/45.50_6.00.json", in); err != nil {
		t.Fatalf("Put : %v", err)
	}
	var out map[string]int
	hit, err := c.Get("tuiles/45.50_6.00.json", &out)
	if err != nil || !hit || out["a"] != 1 {
		t.Fatalf("Get : hit=%v err=%v out=%v", hit, err, out)
	}
}

func TestCacheAbsent(t *testing.T) {
	c := &Cache{Dir: t.TempDir()}
	var out map[string]int
	hit, err := c.Get("inconnu.json", &out)
	if err != nil || hit {
		t.Fatalf("clé absente : hit=%v err=%v, attendu false/nil", hit, err)
	}
}
