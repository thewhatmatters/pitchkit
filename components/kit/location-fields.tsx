"use client";

/**
 * Location in Edit profile (design spec 2026-12-17, location fields): Country, State / Province /
 * Region and City, each a WMDS Combobox (0.6.0), nothing typed freely. Countries load once per page,
 * a country's admin1 list once per country, cities per query from `GET /api/places/cities`.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Combobox, filterComboboxOptions, type ComboboxOption } from "@/components/wmds";
import {
  LOCATION_ADMIN1_BEFORE,
  LOCATION_CHOOSE_COUNTRY_FIRST,
  LOCATION_CITY,
  LOCATION_CITY_EMPTY_HINT,
  LOCATION_CITY_FAILED,
  LOCATION_CITY_PLACEHOLDER,
  LOCATION_CITY_SEARCHING,
  LOCATION_CLEAR_CITY,
  LOCATION_CLEAR_COUNTRY,
  LOCATION_COUNTRY_LOADING_LIST,
  locationCityMore,
  locationCityResults,
  locationClearAdmin1,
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
import { ADMIN1_FIELD_COPY, admin1Kind, placeLabel, rankCountryOptions } from "@/lib/places-label";
import { normalizePlaceSearch } from "@/lib/places-normalize";
import { CITY_SEARCH_LIMIT_MAX, CITY_SEARCH_MIN_CHARS } from "@/lib/places-search";
import { admin1FieldShown, EMPTY_LOCATION, locationRoom, showOldText, trimRoom, withAdmin1, withCity, withCountry, type LocationValue } from "@/lib/location-value";

export type { LocationValue } from "@/lib/location-value";
export { EMPTY_LOCATION } from "@/lib/location-value";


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

/** The dialog's bottom spacer (`LOCATION_SPACER_ATTR` in Edit profile), sized while Location has focus. */
export const LOCATION_SPACER_ATTR = "data-location-spacer";

function spacerFor(el: HTMLElement): HTMLElement | null {
  return el.closest('[role="dialog"]')?.querySelector<HTMLElement>(`[${LOCATION_SPACER_ATTR}]`) ?? null;
}

/** The dialog body: the nearest ancestor that scrolls. */
function scrollerFor(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if (overflow === "auto" || overflow === "scroll") return node;
    if (node.getAttribute("role") === "dialog") break;
  }
  return null;
}

const roomBelow = (body: HTMLElement) => body.scrollHeight - body.clientHeight - body.scrollTop;

/**
 * A focused location field moves just under the dialog header when its list (240px, opening
 * downward) would not fit below it, or always on touch, where a keyboard takes the lower part of the
 * screen (iOS only shrinks the visual viewport, so the body may already be at its maximum scroll). A
 * spacer at the bottom of the body adds only the scroll room that is missing (`locationRoom`). WMDS
 * 0.6.0 does not open the list upward; WMDS #169 will help, this does not depend on it.
 */
export function raiseField(event: React.FocusEvent<HTMLElement>) {
  if (typeof window === "undefined") return;
  const field = event.currentTarget;
  const body = scrollerFor(field) ?? field.closest<HTMLElement>('[role="dialog"]');
  const spacer = spacerFor(field);
  if (!body || !spacer) return;
  const fieldRect = field.getBoundingClientRect();
  const bodyRect = body.getBoundingClientRect();
  const viewport = window.visualViewport;
  // The list is a popover: it may run past the dialog, down to the visible viewport's bottom.
  const visibleBottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
  const current = parseFloat(spacer.style.height) || 0;
  const room = locationRoom({
    fieldTop: fieldRect.top,
    fieldBottom: fieldRect.bottom,
    bodyTop: bodyRect.top,
    visibleBottom,
    viewportHeight: window.innerHeight,
    scrollRoomBelow: roomBelow(body),
    coarse: window.matchMedia("(pointer: coarse)").matches,
  });
  if (room.raise === 0) return;
  // Keep any spacer already there (focus moving between location fields); add only what is missing.
  spacer.style.height = `${current + room.spacer}px`;
  body.scrollTop += room.raise;
}

/**
 * Focus left Location: drop the spacer below what is on screen now, without moving anything, and the
 * rest as the person scrolls back up (`trimRoom`), so the next field stays where the browser put it.
 */
function dropSpacer(event: React.FocusEvent<HTMLElement>) {
  const next = event.relatedTarget as Node | null;
  if (next && event.currentTarget.contains(next)) return;
  const spacer = spacerFor(event.currentTarget);
  const body = scrollerFor(event.currentTarget) ?? event.currentTarget.closest<HTMLElement>('[role="dialog"]');
  if (!spacer || !body) return;
  const fieldset = event.currentTarget;
  const trim = () => {
    // Back in Location: the spacer is in use again.
    if (fieldset.contains(document.activeElement)) return body.removeEventListener("scroll", trim);
    const next = trimRoom(parseFloat(spacer.style.height) || 0, roomBelow(body));
    spacer.style.height = `${next}px`;
    if (next === 0) body.removeEventListener("scroll", trim);
  };
  // After the browser has moved focus (and scrolled the next field into view).
  requestAnimationFrame(() => {
    trim();
    if ((parseFloat(spacer.style.height) || 0) > 0) body.addEventListener("scroll", trim, { passive: true });
  });
}

type Load<T> = { state: "loading" } | { state: "ready"; rows: T } | { state: "failed" };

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
  // A country with no admin1 (Singapore) or a single one (Monaco, Martinique): no State field. The
  // single admin1 is not saved on its own (it would make the kit line "Monaco, Monaco"); a picked city
  // brings its own admin1 (`withCity`).
  const hideAdmin1 = country != null && !admin1FieldShown(admin1.state === "ready" ? admin1.rows.length : null);
  const label = locationLabel(value);

  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-5 border-0 p-0" onBlurCapture={dropSpacer}>
      <div className="flex flex-col gap-1">
        <legend className="p-0 type-label text-fg">{LOCATION_LEGEND}</legend>
        <p className="m-0 type-supporting text-muted">{label ? locationHelpChosen(label) : LOCATION_HELP_EMPTY}</p>
        {/* Not above a list that can't load (before db/021, or an outage): then only the load error shows. */}
        {showOldText(oldText, value, countries.state === "failed") ? (
          <p className="m-0 type-supporting text-muted">{locationHadText(oldText ?? "")}</p>
        ) : null}
      </div>

      <div className="min-w-0 scroll-mt-3" onFocusCapture={raiseField}>
        <Combobox
          label={LOCATION_COUNTRY}
          placeholder={LOCATION_COUNTRY_PLACEHOLDER}
          options={countryOptions}
          value={value.country?.code ?? ""}
          valueLabel={value.country?.name}
          emptyText={LOCATION_COUNTRY_EMPTY}
          // An exact name or other name first ("uk" → United Kingdom), then WMDS's own order.
          filter={(opts, query) => rankCountryOptions(opts, query, filterComboboxOptions)}
          clearable
          clearLabel={LOCATION_CLEAR_COUNTRY}
          disabled={countries.state === "loading" && !value.country}
          disabledReason={LOCATION_COUNTRY_LOADING}
          status={countries.state === "failed" ? "error" : undefined}
          message={countries.state === "failed" ? LOCATION_LISTS_FAILED : undefined}
          onValueChange={(code) => {
            if (code === (value.country?.code ?? "")) return;
            const row = countries.state === "ready" ? countries.rows.find((c) => c.code === code) : undefined;
            // Changing or clearing the country clears State and City.
            onChange(withCountry(value, row ? { code: row.code, name: row.name } : null));
          }}
        />
      </div>

      {hideAdmin1 ? null : (
        <div className="min-w-0 scroll-mt-3" onFocusCapture={raiseField}>
          <Combobox
            // Remount per country so a half-typed state from another country never carries over.
            key={country ?? "none"}
            label={country ? admin1Copy.label : LOCATION_ADMIN1_BEFORE}
            placeholder={admin1Copy.placeholder}
            options={admin1Options}
            value={value.admin1?.id ?? ""}
            valueLabel={value.admin1?.name}
            emptyText={`No ${admin1Copy.label.toLowerCase()} matches`}
            clearable
            clearLabel={locationClearAdmin1(country ? admin1Copy.label : LOCATION_ADMIN1_BEFORE)}
            disabled={!country || (admin1.state === "loading" && !value.admin1)}
            disabledReason={country ? LOCATION_COUNTRY_LOADING_LIST : LOCATION_CHOOSE_COUNTRY_FIRST}
            status={country && admin1.state === "failed" ? "error" : undefined}
            message={country && admin1.state === "failed" ? LOCATION_LISTS_FAILED : undefined}
            onValueChange={(id) => {
              if (id === (value.admin1?.id ?? "")) return;
              const row = admin1Rows.find((a) => a.id === id);
              // Changing or clearing the state clears City.
              onChange(withAdmin1(value, row ? { id: row.id, name: row.name } : null));
            }}
          />
        </div>
      )}

      <div className="min-w-0 scroll-mt-3" onFocusCapture={raiseField}>
        <CityField value={value} onChange={onChange} />
      </div>
    </fieldset>
  );
}

type CityResult = { rows: CityRow[]; total: number };

/**
 * City: WMDS Pattern — city search (Combobox `filter={false}`): the typed text drives a server search
 * (200 ms debounce, 2+ letters, inside the chosen country and state); `loading` is set on the keystroke
 * so the list shows "Searching…" past 300 ms and never flashes "no match".
 */
function CityField({ value, onChange }: { value: LocationValue; onChange: (next: LocationValue) => void }) {
  const country = value.country?.code ?? null;
  const admin1 = value.admin1?.id ?? null;
  const [typed, setTyped] = useState("");
  const [result, setResult] = useState<CityResult>({ rows: [], total: 0 });
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const pending = useRef<{ timer?: number; controller?: AbortController }>({});

  useEffect(() => {
    const current = pending.current;
    return () => {
      window.clearTimeout(current.timer);
      current.controller?.abort();
    };
  }, []);

  // A new country or state starts the search over.
  useEffect(() => {
    const current = pending.current;
    window.clearTimeout(current.timer);
    current.controller?.abort();
    setResult({ rows: [], total: 0 });
    setLoading(false);
    setFailed(false);
  }, [country, admin1]);

  function handleInputChange(text: string) {
    const current = pending.current;
    window.clearTimeout(current.timer);
    current.controller?.abort();
    setFailed(false);
    setTyped(text.trim());
    if (!country || normalizePlaceSearch(text).length < CITY_SEARCH_MIN_CHARS) {
      setResult({ rows: [], total: 0 });
      setLoading(false);
      return;
    }
    setLoading(true);
    const controller = new AbortController();
    current.controller = controller;
    current.timer = window.setTimeout(() => {
      const params = new URLSearchParams({ country, q: text, limit: String(CITY_SEARCH_LIMIT_MAX) });
      if (admin1) params.set("admin1", admin1);
      getJson<{ cities: CityRow[]; total: number }>(`/api/places/cities?${params}`, controller.signal).then(
        (next) => {
          if (controller.signal.aborted) return;
          setResult({ rows: next.cities, total: next.total });
          setLoading(false);
        },
        () => {
          if (controller.signal.aborted) return;
          setResult({ rows: [], total: 0 });
          setLoading(false);
          setFailed(true);
        },
      );
    }, 200);
  }

  const options = useMemo<ComboboxOption[]>(
    () =>
      result.rows.map((c) => ({
        value: String(c.geoname_id),
        label: c.name,
        // State or province at the row's end, so same-named cities can be told apart.
        description: c.admin1_name ?? undefined,
      })),
    [result.rows],
  );

  const where = value.admin1?.name ?? value.country?.name ?? "";

  return (
    <Combobox
      // Remount per country only: a State filled from a picked city must not take focus away (WebKit
      // then scrolls the dialog to the top). A State change clears the city through `value`.
      key={country ?? "none"}
      label={LOCATION_CITY}
      placeholder={LOCATION_CITY_PLACEHOLDER}
      disabled={!country}
      disabledReason={LOCATION_CHOOSE_COUNTRY_FIRST}
      options={options}
      totalResults={result.total}
      filter={false}
      minQueryLength={CITY_SEARCH_MIN_CHARS}
      maxResults={CITY_SEARCH_LIMIT_MAX}
      descriptionPlacement="end"
      loading={loading}
      loadingText={LOCATION_CITY_SEARCHING}
      errorText={failed ? LOCATION_CITY_FAILED : undefined}
      emptyText={locationCityNoMatch(where, typed)}
      emptyDescription={LOCATION_CITY_EMPTY_HINT}
      resultsText={locationCityResults}
      moreText={locationCityMore}
      clearable
      clearLabel={LOCATION_CLEAR_CITY}
      value={value.city ? String(value.city.id) : ""}
      valueLabel={value.city?.name}
      onInputChange={handleInputChange}
      onValueChange={(id) => {
        if (id === "") {
          onChange(withCity(value, null));
          return;
        }
        const row = result.rows.find((c) => String(c.geoname_id) === id);
        if (!row) return;
        onChange(withCity(value, { id: row.geoname_id, name: row.name, admin1_id: row.admin1_id, admin1_name: row.admin1_name }));
      }}
    />
  );
}
