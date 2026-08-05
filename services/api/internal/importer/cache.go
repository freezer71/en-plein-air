package importer

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
)

// Cache : cache disque JSON du pipeline (réponses Overpass par tuile,
// cours d'eau, marqueurs de reprise). Un run interrompu repart d'ici ;
// supprimer le répertoire force un rafraîchissement complet.
type Cache struct {
	Dir string
}

func (c *Cache) path(key string) string {
	return filepath.Join(c.Dir, filepath.FromSlash(key))
}

// Get renvoie (false, nil) si la clé est absente.
func (c *Cache) Get(key string, v any) (bool, error) {
	data, err := os.ReadFile(c.path(key))
	if errors.Is(err, os.ErrNotExist) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if err := json.Unmarshal(data, v); err != nil {
		return false, err
	}
	return true, nil
}

// Put écrit de façon atomique (tmp + rename) : un run tué en pleine
// écriture ne laisse pas d'entrée corrompue.
func (c *Cache) Put(key string, v any) error {
	p := c.path(key)
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		return err
	}
	data, err := json.Marshal(v)
	if err != nil {
		return err
	}
	tmp := p + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, p)
}
