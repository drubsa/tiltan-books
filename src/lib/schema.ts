import { SITE } from '../config';
import type { Book, CategoryKey } from './books';
import { bookPath, categoryPath, volumes } from './books';

const abs = (p: string) => new URL(p, SITE.url).href;
export const publisher = { '@type': 'Organization', '@id': abs('/#organization'), name: 'תלתן', alternateName: 'Tiltan Books' };

export function organizationLd(description: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': abs('/#organization'),
    name: 'תלתן הוצאה לאור',
    alternateName: 'Tiltan Books',
    url: abs('/'),
    logo: abs('/icon-512.png'),
    description,
    email: SITE.email,
    telephone: SITE.phoneIntl,
    contactPoint: { '@type': 'ContactPoint', contactType: 'customer service', email: SITE.email, telephone: SITE.phoneIntl, availableLanguage: 'he' },
  };
}
export const websiteLd = () => ({ '@context': 'https://schema.org', '@type': 'WebSite', url: abs('/'), name: 'תלתן הוצאה לאור', inLanguage: 'he', publisher: { '@id': abs('/#organization') } });

export function breadcrumbLd(items: { name: string; path: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: abs(it.path) })),
  };
}

export function bookLd(b: Book, description: string, imageUrl: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Book',
    '@id': abs(bookPath(b)) + '#book',
    url: abs(bookPath(b)),
    name: b.title,
    description,
    image: imageUrl,
    inLanguage: 'he',
    author: b.author.split(/\s*,\s*/).map((name) => ({ '@type': 'Person', name })),
    ...(b.translator ? { translator: { '@type': 'Person', name: b.translator } } : {}),
    ...(b.pages ? { numberOfPages: b.pages } : {}),
    ...(b.isbn ? { isbn: b.isbn } : {}),
    genre: b.category,
    publisher,
    offers: {
      '@type': 'Offer',
      url: abs(bookPath(b)),
      price: b.price.toFixed(2),
      priceCurrency: 'ILS',
      availability: 'https://schema.org/InStock',
      itemCondition: 'https://schema.org/NewCondition',
      seller: publisher,
    },
  };
}

const steiner = { '@type': 'Person', name: 'רודולף שטיינר', alternateName: 'Rudolf Steiner' };

export function categoryLd(key: CategoryKey, name: string, description: string, list: Book[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    '@id': abs(categoryPath(key)) + '#page',
    url: abs(categoryPath(key)),
    name,
    description,
    inLanguage: 'he',
    isPartOf: { '@type': 'WebSite', url: abs('/') },
    publisher: { '@id': abs('/#organization') },
    mainEntity: {
      '@type': 'ItemList',
      name,
      numberOfItems: list.length,
      itemListElement: list.map((b, i) => ({ '@type': 'ListItem', position: i + 1, url: abs(bookPath(b)), name: b.title })),
    },
  };
}

export function iyunimLd(name: string, description: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    url: abs('/iyunim/'),
    name,
    description,
    inLanguage: 'he',
    publisher: { '@id': abs('/#organization') },
    mainEntity: {
      '@type': 'BookSeries',
      '@id': abs('/iyunim/') + '#series',
      name: 'עיונים אזוטריים',
      url: abs('/iyunim/'),
      inLanguage: 'he',
      author: steiner,
      translator: { '@type': 'Person', name: 'אלישע אבשלום' },
      publisher,
      numberOfItems: volumes.length,
      hasPart: volumes.map((v) => ({ '@type': 'Book', '@id': abs(bookPath(v)) + '#book', url: abs(bookPath(v)), name: v.title, position: v.volume, inLanguage: 'he' })),
    },
  };
}

export function subjectIndexLd(name: string, description: string, pdfPath: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    url: abs('/subject-index/'),
    name,
    description,
    inLanguage: 'he',
    publisher: { '@id': abs('/#organization') },
    mainEntity: {
      '@type': 'DigitalDocument',
      name,
      url: abs(pdfPath),
      encodingFormat: 'application/pdf',
      inLanguage: 'he',
      author: steiner,
      publisher,
    },
  };
}

export function subjectLetterLd(path: string, name: string, description: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    url: abs(path),
    name,
    description,
    inLanguage: 'he',
    isPartOf: { '@type': 'WebPage', url: abs('/subject-index/') },
    author: steiner,
    publisher: { '@id': abs('/#organization') },
  };
}
