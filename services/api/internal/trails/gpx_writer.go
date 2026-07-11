package trails

import (
	"bytes"
	"encoding/json"
	"encoding/xml"
	"errors"
	"fmt"

	"enpleinair/api/internal/seed"
)

// Structures d'écriture GPX 1.1 — miroir du parseur de gpx.go.
type gpxOut struct {
	XMLName  xml.Name    `xml:"gpx"`
	Version  string      `xml:"version,attr"`
	Creator  string      `xml:"creator,attr"`
	Xmlns    string      `xml:"xmlns,attr"`
	Metadata gpxMetadata `xml:"metadata"`
	Track    gpxTrack    `xml:"trk"`
}

type gpxMetadata struct {
	Name string `xml:"name"`
}

type gpxTrack struct {
	Name     string       `xml:"name"`
	Segments []gpxSegment `xml:"trkseg"`
}

type gpxSegment struct {
	Points []gpxPoint `xml:"trkpt"`
}

type gpxPoint struct {
	Lat float64  `xml:"lat,attr"`
	Lon float64  `xml:"lon,attr"`
	Ele *float64 `xml:"ele,omitempty"`
}

// WriteGPX sérialise un sentier en GPX 1.1 (un trkseg par ligne du
// MultiLineString), altitudes interpolées du profil altimétrique stocké.
func WriteGPX(d Detail) ([]byte, error) {
	var geom struct {
		Coordinates [][][]float64 `json:"coordinates"`
	}
	if err := json.Unmarshal(d.GeometryGeoJSON, &geom); err != nil {
		return nil, fmt.Errorf("géométrie illisible : %w", err)
	}

	out := gpxOut{
		Version:  "1.1",
		Creator:  "En Plein Air — enpleinair.app",
		Xmlns:    "http://www.topografix.com/GPX/1/1",
		Metadata: gpxMetadata{Name: d.Name},
		Track:    gpxTrack{Name: d.Name},
	}

	along := 0.0
	var prev seed.Point
	hasPrev := false
	total := 0
	for _, line := range geom.Coordinates {
		var segment gpxSegment
		for _, c := range line {
			if len(c) < 2 {
				return nil, errors.New("coordonnée GeoJSON incomplète")
			}
			p := seed.Point{Lat: c[1], Lng: c[0]}
			if hasPrev {
				along += seed.HaversineM(prev, p)
			}
			prev, hasPrev = p, true
			pt := gpxPoint{Lat: p.Lat, Lon: p.Lng}
			if len(d.ElevationProfile) > 0 {
				ele := seed.ElevationAt(d.ElevationProfile, along)
				pt.Ele = &ele
			}
			segment.Points = append(segment.Points, pt)
			total++
		}
		if len(segment.Points) > 0 {
			out.Track.Segments = append(out.Track.Segments, segment)
		}
	}
	if total < 2 {
		return nil, errors.New("le tracé doit contenir au moins deux points")
	}

	buf := bytes.NewBufferString(xml.Header)
	enc := xml.NewEncoder(buf)
	enc.Indent("", "  ")
	if err := enc.Encode(out); err != nil {
		return nil, err
	}
	buf.WriteByte('\n')
	return buf.Bytes(), nil
}
