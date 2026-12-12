// Testler için sahte OpenAlex / Crossref / Semantic Scholar yanıtları.
// Kayıtlar 12 Aralık 2026'da OpenAlex'ten doğrulanmış gerçek künyelere dayanır.

const OA_WORKS = {
  '10.1086/225469': {
    id: 'https://openalex.org/W2109469951',
    doi: 'https://doi.org/10.1086/225469',
    title: 'The Strength of Weak Ties',
    publication_year: 1973,
    type: 'article',
    is_retracted: false,
    primary_location: { source: { display_name: 'American Journal of Sociology' } },
    authorships: [{ author: { display_name: 'Mark S. Granovetter', orcid: null } }],
  },
  '10.1016/s0140-6736(97)11096-0': {
    id: 'https://openalex.org/W2117847125',
    doi: 'https://doi.org/10.1016/s0140-6736(97)11096-0',
    title: 'RETRACTED: Ileal-lymphoid-nodular hyperplasia, non-specific colitis, and pervasive developmental disorder in children',
    publication_year: 1998,
    type: 'article',
    is_retracted: true,
    primary_location: { source: { display_name: 'The Lancet' } },
    authorships: [
      { author: { display_name: 'Andrew J. Wakefield' } },
      { author: { display_name: 'Simon H Murch' } },
      { author: { display_name: 'Andrew Anthony' } },
    ],
  },
  '10.1177/0037768608100341': {
    id: 'https://openalex.org/W2099367257',
    doi: 'https://doi.org/10.1177/0037768608100341',
    title: 'Islam and the Turkish Cypriots',
    publication_year: 2009,
    type: 'article',
    is_retracted: false,
    primary_location: { source: { display_name: 'Social Compass' } },
    authorships: [{ author: { display_name: 'Birol A. Yeşilada', orcid: 'https://orcid.org/0000-0000-0000-0000' } }],
  },
};

const OA_SEARCH = [
  {
    id: 'https://openalex.org/W7238695337',
    doi: null,
    title: 'Sosyoloji Alanındaki Türkiye Adresli Bilimsel Yayınların İncelemesi',
    publication_year: 2017,
    type: 'article',
    is_retracted: false,
    primary_location: { source: { display_name: 'İnsan ve Toplum Bilimleri Araştırmaları Dergisi' } },
    authorships: [{ author: { display_name: 'E. Arık' } }, { author: { display_name: 'Sema Akboğa Demir' } }],
  },
];

function crossrefOf(w) {
  return {
    DOI: w.doi.replace('https://doi.org/', ''),
    title: [w.title],
    author: w.authorships.map((a) => {
      const parts = a.author.display_name.split(' ');
      return { given: parts.slice(0, -1).join(' '), family: parts[parts.length - 1] };
    }),
    issued: { 'date-parts': [[w.publication_year]] },
    'container-title': [w.primary_location.source.display_name],
    type: 'journal-article',
  };
}

function json(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

/** fetch yerine geçen sahte işlev. */
export async function mockFetch(url) {
  const u = new URL(url);
  calls.push(u.toString());
  if (u.host === 'api.openalex.org') {
    const m = u.pathname.match(/^\/works\/doi:(.+)$/);
    if (m) {
      const w = OA_WORKS[decodeURIComponent(m[1]).toLowerCase()];
      return w ? json(w) : json({ error: 'not found' }, 404);
    }
    if (u.pathname === '/works') {
      const q = (u.searchParams.get('search') || '').toLowerCase();
      if (q.includes('sosyoloji')) return json({ results: OA_SEARCH });
      if (q.includes('weak ties')) return json({ results: [OA_WORKS['10.1086/225469']] });
      return json({ results: [] });
    }
  }
  if (u.host === 'api.crossref.org') {
    const m = u.pathname.match(/^\/works\/(.+)$/);
    if (m) {
      const w = OA_WORKS[decodeURIComponent(m[1]).toLowerCase()];
      return w ? json({ message: crossrefOf(w) }) : json({}, 404);
    }
    const q = (u.searchParams.get('query.bibliographic') || '').toLowerCase();
    if (q.includes('weak ties')) return json({ message: { items: [crossrefOf(OA_WORKS['10.1086/225469'])] } });
    // İlgisiz bir sonuç döner, uygulama bunu eşleşme saymamalı
    return json({ message: { items: [{ DOI: '10.9999/x', title: ['Completely unrelated paper on fluid dynamics'], author: [{ family: 'Doe', given: 'J.' }], issued: { 'date-parts': [[2001]] } }] } });
  }
  if (u.host === 'api.semanticscholar.org') return json({ error: 'Title match not found' }, 404);
  return json({}, 404);
}

export const calls = [];
