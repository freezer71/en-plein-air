package main

import "testing"

func TestScopeFromDatabaseURL(t *testing.T) {
	cases := []struct {
		name string
		url  string
		want string
	}{
		{
			name: "url standard",
			url:  "postgresql://epa:secret@db.railway.internal:5432/epa",
			want: "db.railway.internal_5432_epa",
		},
		{
			name: "hote et segment avec caracteres a assainir",
			url:  "postgresql://epa:s3cr3t!@10.0.0.1:5432/epa?sslmode=disable",
			want: "10.0.0.1_5432_epa",
		},
		{
			name: "url invalide",
			url:  "postgres://%zz",
			want: "",
		},
		{
			name: "sans hote",
			url:  "postgres:///epa",
			want: "",
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := scopeFromDatabaseURL(tc.url); got != tc.want {
				t.Fatalf("scopeFromDatabaseURL(%q) = %q, attendu %q", tc.url, got, tc.want)
			}
		})
	}
}
