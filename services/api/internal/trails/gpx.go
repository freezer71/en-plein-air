package trails

import (
	"encoding/xml"
	"errors"
	"fmt"

	"enpleinair/api/internal/seed"
)

type gpxFile struct {
	Tracks []struct {
		Segments []struct {
			Points []struct {
				Lat float64  `xml:"lat,attr"`
				Lon float64  `xml:"lon,attr"`
				Ele *float64 `xml:"ele"`
			} `xml:"trkpt"`
		} `xml:"trkseg"`
	} `xml:"trk"`
}

// ParseGPX extrait la polyligne d'un fichier GPX (tous segments concaténés)
// et les altitudes si le fichier en contient (nil sinon).
func ParseGPX(data []byte) ([]seed.Point, []float64, error) {
	var file gpxFile
	if err := xml.Unmarshal(data, &file); err != nil {
		return nil, nil, fmt.Errorf("GPX illisible : %w", err)
	}

	var points []seed.Point
	var elevations []float64
	withEle := true
	for _, trk := range file.Tracks {
		for _, segment := range trk.Segments {
			for _, p := range segment.Points {
				points = append(points, seed.Point{Lat: p.Lat, Lng: p.Lon})
				if p.Ele == nil {
					withEle = false
				} else {
					elevations = append(elevations, *p.Ele)
				}
			}
		}
	}
	if len(points) < 2 {
		return nil, nil, errors.New("le GPX doit contenir au moins deux points de trace")
	}
	if !withEle || len(elevations) != len(points) {
		elevations = nil
	}
	return points, elevations, nil
}
