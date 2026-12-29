package inventory

import "testing"

func TestIsValidVersion(t *testing.T) {
	cases := map[string]bool{
		"v0.1.0":        true,
		"v1.2.3":        true,
		"not-a-version": false,
		"0.1.0":         false, // semver requires the leading "v"
	}
	for name, want := range cases {
		if got := IsValidVersion(name); got != want {
			t.Errorf("IsValidVersion(%q) = %v, want %v", name, got, want)
		}
	}
}
