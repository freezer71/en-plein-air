-- +goose Up
-- Points d'intérêt OSM le long des sentiers : eau (fontaines, sources,
-- robinets) et aires de bivouac/camping officielles. Table séparée d'OSM
-- (ODbL) recalculée à l'import — mêmes règles que bivouac_spots.
CREATE TABLE trail_pois (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    trail_id uuid NOT NULL REFERENCES trails(id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('water', 'camp')),
    -- Eau : true = potable explicite (amenity=drinking_water, robinet),
    -- false = taggée non potable, NULL = source sans information.
    potable boolean,
    name text,
    geom geometry(Point, 4326) NOT NULL,
    along_m integer NOT NULL,
    osm_id bigint
);

CREATE INDEX trail_pois_trail_idx ON trail_pois (trail_id);

-- +goose Down
DROP TABLE trail_pois;
