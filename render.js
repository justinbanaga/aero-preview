// Shared by the page (live refresh on aerostays.co.uk) and tools/aero-snapshot.mjs
// (build-time stamp). One source of truth for every number and every data-driven block.
// Rules ported from the live site: served rates only, whole pounds, no rating under 4.0,
// skip listings with no price, apartment count is the sum of area counts.

export const SITE = 'https://aerostays.co.uk';
export const API = 'https://api.aerostays.co.uk/api/v1';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const pounds = (m) => (m && typeof m.amountMinor === 'number')
  ? '£' + Math.round(m.amountMinor / 100).toLocaleString('en-GB') : null;
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
const rating = (r) => (typeof r === 'number' && r >= 4 ? r.toFixed(1) : null);
const tidy = (s) => String(s || '').replace(/\s+/g, ' ').trim();

// raw = { areas, listings, reviews } as returned by the three GET endpoints.
export function shape(raw, fetchedAt) {
  const areas = (raw.areas.items || []).map((a) => ({
    id: a.id, name: a.name, zone: a.zone, tube: a.tube, count: a.listingCount || 0,
    night: pounds(a.fromRates && a.fromRates.nightly && a.fromRates.nightly.price),
    week: pounds(a.fromRates && a.fromRates.weekly && a.fromRates.weekly.price),
    month: pounds(a.fromRates && a.fromRates.monthly && a.fromRates.monthly.price),
    nightMinor: a.fromRates && a.fromRates.nightly && a.fromRates.nightly.price ? a.fromRates.nightly.price.amountMinor : null,
  }));
  const priced = areas.filter((a) => a.nightMinor != null);
  const cheapest = priced.slice().sort((a, b) => a.nightMinor - b.nightMinor)[0];
  const busiest = areas.filter((a) => a.night && a.week && a.month).sort((a, b) => b.count - a.count)[0];
  const cards = (raw.listings.items || []).filter((l) => l.active !== false && l.basePrice && l.rates && l.rates.nightly && l.rates.nightly.price)
    .slice(0, 3).map((l) => ({
      slug: l.slug, title: tidy(l.title), area: l.areaName, beds: l.bedrooms, baths: l.bathrooms, sleeps: l.accommodates,
      photo: l.photos && l.photos[0], alt: l.altText || (tidy(l.title) + ', ' + l.areaName),
      night: pounds(l.rates.nightly.price), month: pounds(l.rates.monthly && l.rates.monthly.price),
      cleaning: pounds(l.fees && l.fees.cleaning), rating: rating(l.rating), reviews: l.reviewCount || 0,
    }));
  const agg = raw.reviews.channelAggregate || {};
  const quotes = (raw.reviews.items || []).slice(0, 3).map((q) => ({
    body: tidy(q.body), listing: tidy(q.listing && q.listing.title), area: q.listing && q.listing.areaName,
    date: new Date(q.submittedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }),
    rating: typeof q.rating === 'number' ? q.rating.toFixed(1) : null,
  }));
  const total = areas.reduce((n, a) => n + a.count, 0) || raw.listings.total || null;
  return {
    fetchedAt, asof: new Date(fetchedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' }),
    count: total, areaCount: areas.length, from: cheapest ? cheapest.night : null,
    avg: typeof agg.average === 'number' && agg.average >= 4 ? agg.average.toFixed(1) : null, rcount: agg.count || null,
    published: raw.reviews.total || null, areas, busiest, cards, quotes,
  };
}

const stars = '<span class="stars" aria-hidden="true">★★★★★</span>';

export const blocks = {
  cards: (d) => d.cards.map((c, i) => `
    <article class="flat${i === 0 ? ' flat--lead' : ''}">
      <a class="flat__img" href="${SITE}/property/${esc(c.slug)}" tabindex="-1" aria-hidden="true"><img src="${esc(c.photo)}" alt="" loading="lazy" decoding="async"></a>
      <div class="flat__body">
        <h3><a href="${SITE}/property/${esc(c.slug)}">${esc(c.title)}</a></h3>
        <p class="flat__meta">${esc(c.area)} · ${plural(c.beds, 'bedroom', 'bedrooms')} · ${plural(c.baths, 'bath', 'baths')} · sleeps ${c.sleeps}</p>
        <p class="flat__price">from <b class="num">${c.night}</b>/night${c.rating ? ` <span class="flat__rating">${stars} <span class="num">${c.rating}</span> (${c.reviews})</span>` : ''}</p>
        <p class="flat__fine">${c.cleaning ? `+ <span class="num">${c.cleaning}</span> cleaning fee per stay` : ''}${c.cleaning && c.month ? ' · ' : ''}${c.month ? `Monthly: <span class="num">${c.month}</span>` : ''}</p>
      </div>
    </article>`).join(''),

  chips: (d) => d.areas.map((a) => `
    <li><button type="button" class="chip" data-area="${esc(a.id)}" data-name="${esc(a.name)}" data-zone="${esc(a.zone)}" data-count="${a.count}" data-night="${a.night || ''}" aria-pressed="false">${esc(a.name)} <span class="num">${a.count}</span></button></li>`).join(''),

  areaOptions: (d) => '<option value="">All of London</option>' + d.areas.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join(''),

  areaTable: (d) => d.areas.map((a) => `
    <tr><th scope="row"><a href="${SITE}/locations/${esc(a.id)}">${esc(a.name)}</a><small>${esc(a.zone)} · ${esc(a.tube || '')}</small></th>
      <td class="num">${plural(a.count, 'apartment', 'apartments')}</td>
      <td class="num">${a.night ? a.night + '/night' : ''}</td><td class="num">${a.week ? a.week + '/wk' : ''}</td><td class="num">${a.month ? a.month + '/mo' : ''}</td></tr>`).join(''),

  rates: (d) => !d.busiest ? '' : `
    <li><a href="${SITE}/properties"><span class="rate__mode">Nightly</span><span class="rate__price">from <b class="num">${d.busiest.night}</b>/night</span><span class="rate__note">Flexible city stays</span></a></li>
    <li><a href="${SITE}/properties?mode=weekly"><span class="rate__mode">Weekly</span><span class="rate__price">from <b class="num">${d.busiest.week}</b>/wk</span><span class="rate__note">7+ nights, save up to 5%</span></a></li>
    <li><a href="${SITE}/properties?mode=monthly"><span class="rate__mode">Monthly</span><span class="rate__price">from <b class="num">${d.busiest.month}</b>/mo</span><span class="rate__note">30+ nights, save up to 10%</span></a></li>`,

  quote: (d, i = 0) => { const q = d.quotes[i]; return !q ? '' : `
    <blockquote class="quote"><p>${esc(q.body)}</p>
      <footer>Verified stay · Airbnb · ${esc(q.listing)} · ${esc(q.area)} · ${esc(q.date)}${q.rating ? ' · <span class="num">' + q.rating + '</span>/5' : ''}</footer></blockquote>`; },
  quote1: (d) => blocks.quote(d, 0),
  quote2: (d) => blocks.quote(d, 2),
  quotes: (d) => d.quotes.map((_, i) => blocks.quote(d, i)).join(''),
};

export const scalars = (d) => ({
  count: d.count, areaCount: d.areaCount, from: d.from, avg: d.avg, rcount: d.rcount, published: d.published,
  asof: d.asof, busiest: d.busiest ? d.busiest.name : '',
});

// Build-time: fill {{key}} and {{block:name}} in a template string.
export function stamp(template, d) {
  const s = scalars(d);
  return template
    .replace(/\{\{block:(\w+)\}\}/g, (_, k) => (blocks[k] ? blocks[k](d) : ''))
    .replace(/\{\{(\w+)\}\}/g, (_, k) => (s[k] == null ? '' : esc(s[k])));
}

// Run time: replace the same spots in the live DOM.
export function apply(doc, d) {
  const s = scalars(d);
  doc.querySelectorAll('[data-k]').forEach((el) => { const v = s[el.getAttribute('data-k')]; if (v != null) el.textContent = v; });
  doc.querySelectorAll('[data-block]').forEach((el) => {
    const k = el.getAttribute('data-block');
    if (!blocks[k]) return;
    const keep = el.tagName === 'SELECT' ? el.value : null;
    el.innerHTML = blocks[k](d);
    if (keep != null) el.value = keep;
  });
}
