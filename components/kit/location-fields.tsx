"use client";

/**
 * Location in Edit profile (design spec 2026-12-17, location fields): Country, State / Province /
 * Region and City, each a WMDS Combobox, nothing typed freely. Countries load once per page, a
 * country's admin1 list once per country, cities per query from `GET /api/places/cities` (the spec's
 * workaround for options that load as you type: the typed text drives a fetch, the fetched rows are
 * the options, and `filter` hands them back unchanged).
 *
 * Waiting on WMDS (not patched here): a visible clear button (Escape clears today), a footer line
 * with the server's total ("Showing 5 of 41"), a closed list under 2 letters, a two-line empty
 * message, and aria-describedby on a disabled field.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Combobox, type ComboboxOption } from "@/components/wmds";
import {
  LOCATION_ADMIN1_BEFORE,
  LOCATION_CHOOSE_COUNTRY_FIRST,
  LOCATION_CITY,
  LOCATION_CITY_FAILED,
  LOCATION_CITY_PLACEHOLDER,
  LOCATION_CITY_SEARCHING,
  LOCATION_CITY_TYPE_MORE,
  LOCATION_COUNTRY,
  LOCATION_COUNTRY_EMPTY,
  LOCATION_COUNTRY_LOADING,
  LOCATION_COUNTRY_PLACEHOLDER,
  LOCATION_HELP_EMPTY,
  LOCATION_LEGEND,
  LOCATION_LISTS_FAILED,
  locationCityNoMatch,
  locationHadText,
  locationHelpChosen,
} from "@/lib/copy";
import type { KitPlace, KitPlaceSelection } from "@/lib/kit-profile";
import { ADMIN1_FIELD_COPY, admin1Kind, placeLabel } from "@/lib/places-label";
import { normalizePlaceSearch } from "@/lib/places-normalize";
import { CITY_SEARCH_LIMIT_MAX, CITY_SEARCH_MIN_CHARS } from "@/lib/places-search";

export type LocationValue = {
  country: { code: string; name: string } | null;
  admin1: { id: string; name: string } | null;
  city: { id: number; name: string; admin1_id: string | null; admin1_name: string | null } | null;
};

export const EMPTY_LOCATION: LocationValue = { country: null, admin1: null, city: null };

export function locationFromPlace(place: KitPlace | null): LocationValue {
  if (!place) return EMPTY_LOCATION;
  return {
    country: { code: place.country_code, name: place.country_name },
    admin1: place.admin1_id ? { id: place.admin1_id, name: place.admin1_name ?? place.admin1_id } : null,
    city:
      place.city_geoname_id != null
        ? { id: place.city_geoname_id, name: place.city_name ?? place.label, admin1_id: place.admin1_id, admin1_name: place.admin1_name }
        : null,
  };
}

/** What the profile patch sends: ids only (the server resolves names and the kit line). */
export function locationSelection(value: LocationValue): KitPlaceSelection | null {
  if (!value.country) return null;
  return {
    country_code: value.country.code,
    admin1_id: value.admin1?.id ?? value.city?.admin1_id ?? null,
    city_geoname_id: value.city?.id ?? null,
  };
}

export function sameLocation(a: LocationValue, b: LocationValue): boolean {
  return JSON.stringify(locationSelection(a)) === JSON.stringify(locationSelection(b));
}

export function locationLabel(value: LocationValue): string | null {
  return placeLabel({
    country_code: value.country?.code ?? null,
    country_name: value.country?.name ?? null,
    admin1_name: value.admin1?.name ?? value.city?.admin1_name ?? null,
    city_name: value.city?.name ?? null,
  });
}

type CountryRow = { code: string; name: string; keywords: string[] };
type Admin1Row = { id: string; name: string };
type CityRow = { geoname_id: number; name: string; admin1_id: string | null; admin1_name: string | null };

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(path, { signal, headers: { Accept: "application/json" }, credentials: "same-origin" });
  if (!res.ok) throw new Error(`places ${res.status}`);
  return (await res.json()) as T;
}

// Once per page: the lists change only on a GeoNames re-import.
let countriesRequest: Promise<CountryRow[]> | null = null;
const admin1Requests = new Map<string, Promise<Admin1Row[]>>();

function loadCountries(): Promise<CountryRow[]> {
  countriesRequest ??= getJson<{ countries: CountryRow[] }>("/api/places/countries").then((r) => r.countries);
  countriesRequest.catch(() => (countriesRequest = null));
  return countriesRequest;
}

function loadAdmin1(country: string): Promise<Admin1Row[]> {
  let request = admin1Requests.get(country);
  if (!request) {
    request = getJson<{ admin1: Admin1Row[] }>(`/api/places/admin1?country=${encodeURIComponent(country)}`).then((r) => r.admin1);
    request.catch(() => admin1Requests.delete(country));
    admin1Requests.set(country, request);
  }
  return request;
}

type Load<T> = { state: "loading" } | { state: "ready"; rows: T } | { state: "failed" };

/** Phones: bring the focused field to the top of the dialog body so its results fit above the keyboard. */
function scrollFieldUp(event: React.FocusEvent<HTMLDivElement>) {
  if (typeof window === "undefined" || !window.matchMedia("(max-width: 767px)").matches) return;
  const field = event.currentTarget;
  window.setTimeout(() => field.scrollIntoView({ block: "start", behavior: "smooth" }), 60);
}

export function LocationFields({
  value,
  onChange,
  oldText,
}: {
  value: LocationValue;
  onChange: (next: LocationValue) => void;
  /** The old free-text city, shown once ("You had …") while no place is picked. */
  oldText: string | null;
}) {
  const [countries, setCountries] = useState<Load<CountryRow[]>>({ state: "loading" });
  const [admin1, setAdmin1] = useState<Load<Admin1Row[]>>({ state: "loading" });
  const country = value.country?.code ?? null;

  useEffect(() => {
    let live = true;
    loadCountries().then(
      (rows) => live && setCountries({ state: "ready", rows }),
      () => live && setCountries({ state: "failed" }),
    );
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!country) return;
    let live = true;
    setAdmin1({ state: "loading" });
    loadAdmin1(country).then(
      (rows) => live && setAdmin1({ state: "ready", rows }),
      () => live && setAdmin1({ state: "failed" }),
    );
    return () => {
      live = false;
    };
  }, [country]);

  const countryOptions = useMemo<ComboboxOption[]>(
    () =>
      countries.state === "ready"
        ? countries.rows.map((c) => ({ value: c.code, label: c.name, keywords: c.keywords }))
        : value.country
          ? [{ value: value.country.code, label: value.country.name }]
          : [],
    [countries, value.country],
  );
  const admin1Rows = admin1.state === "ready" ? admin1.rows : [];
  const admin1Options = useMemo<ComboboxOption[]>(() => {
    const rows = admin1Rows.map((a) => ({ value: a.id, label: a.name }));
    // The stored state shows while its list loads.
    if (value.admin1 && !rows.some((r) => r.value === value.admin1!.id)) rows.unshift({ value: value.admin1.id, label: value.admin1.name });
    return rows;
  }, [admin1Rows, value.admin1]);

  const kind = admin1Kind(country);
  const admin1Copy = ADMIN1_FIELD_COPY[kind];
  // A country GeoNames lists no admin1 for (Singapore, Monaco): no State field at all.
  const hideAdmin1 = country != null && admin1.state === "ready" && admin1.rows.length === 0;
  const label = locationLabel(value);

  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-5 border-0 p-0">
      <div className="flex flex-col gap-1">
        <legend className="p-0 type-label text-fg">{LOCATION_LEGEND}</legend>
        <p className="m-0 type-supporting text-muted">{label ? locationHelpChosen(label) : LOCATION_HELP_EMPTY}</p>
        {oldText && !value.country ? <p className="m-0 type-supporting text-muted">{locationHadText(oldText)}</p> : null}
      </div>

      <div className="min-w-0 scroll-mt-2" onFocusCapture={scrollFieldUp}>
        <Combobox
          label={LOCATION_COUNTRY}
          placeholder={countries.state === "loading" ? LOCATION_COUNTRY_LOADING : LOCATION_COUNTRY_PLACEHOLDER}
          options={countryOptions}
          value={value.country?.code ?? ""}
          emptyText={LOCATION_COUNTRY_EMPTY}
          disabled={countries.state === "loading" && !value.country}
          status={countries.state === "failed" ? "error" : undefined}
          message={countries.state === "failed" ? LOCATION_LISTS_FAILED : undefined}
          onValueChange={(code) => {
            if (code === (value.country?.code ?? "")) return;
            const row = countries.state === "ready" ? countries.rows.find((c) => c.code === code) : undefined;
            // Changing or clearing the country clears State and City.
            onChange({ country: row ? { code: row.code, name: row.name } : null, admin1: null, city: null });
          }}
        />
      </div>

      {hideAdmin1 ? null : (
        <div className="min-w-0 scroll-mt-2" onFocusCapture={scrollFieldUp}>
          <Combobox
            // Remount per country so a half-typed state from another country never carries over.
            key={country ?? "none"}
            label={country ? admin1Copy.label : LOCATION_ADMIN1_BEFORE}
            placeholder={country ? admin1Copy.placeholder : LOCATION_CHOOSE_COUNTRY_FIRST}
            options={admin1Options}
            value={value.admin1?.id ?? ""}
            emptyText={`No ${admin1Copy.label.toLowerCase()} matches`}
            disabled={!country || (admin1.state === "loading" && !value.admin1)}
            status={country && admin1.state === "failed" ? "error" : undefined}
            message={country && admin1.state === "failed" ? LOCATION_LISTS_FAILED : undefined}
            onValueChange={(id) => {
              if (id === (value.admin1?.id ?? "")) return;
              const row = admin1Rows.find((a) => a.id === id);
              // Changing or clearing the state clears City.
              onChange({ ...value, admin1: row ? { id: row.id, name: row.name } : null, city: null });
            }}
          />
        </div>
      )}

      <div className="min-w-0 scroll-mt-2" onFocusCapture={scrollFieldUp}>
        <CityField value={value} onChange={onChange} />
      </div>
    </fieldset>
  );
}

type CitySearch =
  | { state: "idle" }
  | { state: "loading"; slow: boolean }
  | { state: "ready"; rows: CityRow[]; total: number; typed: string }
  | { state: "failed" };

function CityField({ value, onChange }: { value: LocationValue; onChange: (next: LocationValue) => void }) {
  const country = value.country?.code ?? null;
  const admin1 = value.admin1?.id ?? null;
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState<CitySearch>({ state: "idle" });
  const [rows, setRows] = useState<CityRow[]>([]);
  const request = useRef(0);

  useEffect(() => {
    const q = normalizePlaceSearch(typed);
    if (!country || q.length < CITY_SEARCH_MIN_CHARS) {
      request.current += 1;
      setSearch({ state: "idle" });
      setRows([]);
      return;
    }
    const id = ++request.current;
    const controller = new AbortController();
    // 200 ms debounce; "Searching…" only once a request runs past 300 ms.
    const debounce = window.setTimeout(() => {
      setSearch((prev) => (prev.state === "loading" ? prev : { state: "loading", slow: false }));
      const slow = window.setTimeout(() => {
        if (request.current === id) setSearch({ state: "loading", slow: true });
      }, 300);
      const params = new URLSearchParams({ country, q: typed, limit: String(CITY_SEARCH_LIMIT_MAX) });
      if (admin1) params.set("admin1", admin1);
      getJson<{ cities: CityRow[]; total: number }>(`/api/places/cities?${params}`, controller.signal).then(
        (result) => {
          window.clearTimeout(slow);
          if (request.current !== id) return;
          setRows(result.cities);
          setSearch({ state: "ready", rows: result.cities, total: result.total, typed });
        },
        () => {
          window.clearTimeout(slow);
          if (request.current !== id || controller.signal.aborted) return;
          setRows([]);
          setSearch({ state: "failed" });
        },
      );
    }, 200);
    return () => {
      window.clearTimeout(debounce);
      controller.abort();
    };
  }, [typed, country, admin1]);

  const shown = search.state === "loading" && search.slow ? [] : rows;
  const shownIds = useMemo(() => new Set(shown.map((c) => String(c.geoname_id))), [shown]);
  const options = useMemo<ComboboxOption[]>(() => {
    const list: ComboboxOption[] = shown.map((c) => ({
      value: String(c.geoname_id),
      label: c.name,
      // State or province on the right, so same-named cities can be told apart.
      end: c.admin1_name ? <span className="text-muted">{c.admin1_name}</span> : undefined,
    }));
    // The chosen city stays an option (hidden from the list) so the field can show its name.
    if (value.city && !shownIds.has(String(value.city.id))) list.push({ value: String(value.city.id), label: value.city.name });
    return list;
  }, [shown, shownIds, value.city]);

  const where = value.admin1?.name ?? value.country?.name ?? "";
  const emptyText =
    search.state === "failed"
      ? LOCATION_CITY_FAILED
      : search.state === "loading"
        ? LOCATION_CITY_SEARCHING
        : search.state === "ready"
          ? locationCityNoMatch(where, search.typed.trim())
          : LOCATION_CITY_TYPE_MORE;

  return (
    <Combobox
      key={`${country ?? "none"}:${admin1 ?? ""}`}
      label={LOCATION_CITY}
      placeholder={country ? LOCATION_CITY_PLACEHOLDER : LOCATION_CHOOSE_COUNTRY_FIRST}
      disabled={!country}
      options={options}
      // Rows come from the server already matched and ranked; only the chosen city's extra row is dropped.
      filter={(opts) => opts.filter((o) => shownIds.has(o.value))}
      maxResults={CITY_SEARCH_LIMIT_MAX}
      value={value.city ? String(value.city.id) : ""}
      emptyText={emptyText}
      onInputChange={setTyped}
      onValueChange={(id) => {
        if (id === "") {
          onChange({ ...value, city: null });
          return;
        }
        const row = rows.find((c) => String(c.geoname_id) === id);
        if (!row) return;
        const city = { id: row.geoname_id, name: row.name, admin1_id: row.admin1_id, admin1_name: row.admin1_name };
        // Fast path: country, then city. An empty State fills from the city.
        const fill = value.admin1 == null && row.admin1_id ? { id: row.admin1_id, name: row.admin1_name ?? row.admin1_id } : value.admin1;
        onChange({ ...value, admin1: fill, city });
      }}
    />
  );
}
