import { useState } from 'react';
import Link from 'next/link';
import Head from 'next/head';
import Layout from '../../components/Layout';
import { Cover,dateLabel,freeGuide,labels } from '../../components/education/Publications';
import { useMemberData } from '../../utils/use-member-data';

import { downloadGuide } from '../../utils/analytics.mjs';

export default function Library() {
  const {data,loading,error}=useMemberData('/api/education/library');
  const [search,setSearch]=useState('');
  const [category,setCategory]=useState('');
  const [type,setType]=useState('');
  const list=data?.items || [];
  const items=list.filter((item) => (!category || item.category_name===category) && (!type || item.list.some((edition) => edition.sources.includes(type))) && `${item.title} ${item.author} ${item.summary}`.toLowerCase().includes(search.trim().toLowerCase()));
  return <Layout><Head><title>My Library | Unboxed Together</title><meta name="robots" content="noindex,nofollow" /></Head>
    <section className="edu-shell edu-content"><Link href="/members" className="edu-text-link">← My Dashboard</Link><p className="edu-eyebrow">Your collection / Recently added first</p><h1>My Library</h1><p>Your Unboxed Together publications, saved to your account.</p>
      <div className="edu-filters"><label>Search library<input value={search} onChange={(event) => setSearch(event.target.value)} type="search" /></label><label>Category<select value={category} onChange={(event) => setCategory(event.target.value)}><option value="">All categories</option>{[...new Set(list.map((item) => item.category_name))].map((name) => <option key={name}>{name}</option>)}</select></label><label>Access type<select value={type} onChange={(event) => setType(event.target.value)}><option value="">All types</option>{Object.entries(labels).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label></div>
      {error?<p role="alert">{error}</p>:loading?<p role="status">Loading your library…</p>:!items.length?<div className="edu-empty"><p>{list.length?'No resources match your filters.':'Your library is empty. Start with a free resource from our collection.'}</p><Link className="edu-button" href="/education">Browse the Library</Link></div>:<div className="edu-grid">{items.map((item) => {
        const editions=type?item.list.filter((edition) => edition.sources.includes(type)):item.list;
        const current=editions[0];
        const percent=Math.round(current.furthest/current.page_count*100);
        const editionActions=(edition) => <div className="edu-actions">{item.online && <Link className="edu-button" href={`/members/reader/${item.slug}?version=${edition.version_id}`}>{edition.furthest?'Continue reading':'Read guide'}</Link>}{item.downloadable && <a className="edu-text-link" href={`/api/education/publication/${item.slug}/download?version=${edition.version_id}`} onClick={(event) => downloadGuide(event, `${item.slug}.pdf`, item.slug === freeGuide)}>Download PDF</a>}</div>;
        return <article className="edu-card" key={item.slug}><Cover product={{...item,edition:current.edition}} /><div className="edu-card-body"><p className="edu-eyebrow">{current.sources.map((source) => labels[source]).join(' / ')}</p><h2>{item.title}</h2><p>{item.summary}</p><p className="edu-meta">{item.author} · {item.category_name} · {current.edition} · Added {dateLabel(current.date_added)}</p>{item.online && <label className="edu-progress">{percent}% read<progress value={percent} max="100" /></label>}{editionActions(current)}{editions.length>1 && <details><summary>Available editions ({editions.length})</summary>{editions.map((edition) => <div key={edition.version_id}><h3>{edition.edition}</h3><p>{edition.changes}</p>{editionActions(edition)}</div>)}</details>}</div></article>;
      })}</div>}
    </section>
  </Layout>;
}
