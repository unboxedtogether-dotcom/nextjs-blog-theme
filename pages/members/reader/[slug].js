import { useEffect,useRef,useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/router';
import { useMemberData } from '../../../utils/use-member-data';
import { educationRequest,freeGuide,useEducation } from '../../../components/education/Publications';

import { downloadGuide } from '../../../utils/analytics.mjs';

function Reader({publication,base,returnHref,slug}) {
  const [page,setPage]=useState(publication.state?.page || 1);
  const [furthest,setFurthest]=useState(publication.state?.furthest || 0);
  const [scale,setScale]=useState(100);
  const [fit,setFit]=useState('screen');
  const [marks,setMarks]=useState(publication.marks || []);
  const [draft,setDraft]=useState(marks.find((mark) => mark.page===page)?.note || '');
  const [notice,setNotice]=useState('');
  const [retry,setRetry]=useState(0);
  const [saving,setSaving]=useState(false);
  const screen=useRef(null);
  const stage=useRef(null);
  const {data,error}=useEducation(`${base}/page?version=${publication.version}&page=${page}&preview=${publication.preview?'1':'0'}&retry=${retry}`);
  const active=marks.find((mark) => mark.page===page);
  const move=(next) => {
    if (next<1 || next>publication.pages || next===page || saving) return;
    setPage(next);setNotice('');setDraft(marks.find((mark) => mark.page===next)?.note || '');stage.current?.scrollTo(0,0);
  };
  useEffect(() => {
    if (!data || publication.preview) return;
    let current=true;
    educationRequest(`${base}/save?version=${publication.version}&page=${page}`,{}).then(() => {if(current) setFurthest((previous) => Math.max(previous,page));}).catch(() => {if(current) setNotice('Reading position could not be saved.');});
    return () => {current=false;};
  },[base,publication.version,publication.preview,page,data]);
  const saveMark=async (change) => {
    setNotice('');setSaving(true);
    try {
      await educationRequest(`${base}/save?version=${publication.version}&page=${page}`,change);
      setMarks((previous) => [...previous.filter((mark) => mark.page!==page),{...active,...change,page}]);
      setNotice('Saved privately.');
    } catch (failure) {setNotice(failure.message);} finally {setSaving(false);}
  };
  const fullscreen=async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else if (screen.current?.requestFullscreen) await screen.current.requestFullscreen(); else setNotice('Full screen is not supported by this browser.'); }
    catch {setNotice('Full screen is not available right now.');}
  };
  return <main ref={screen} className={`edu-reader ${publication.printable?'':'edu-no-print'}`} onKeyDown={(event) => {
    if (['INPUT','TEXTAREA','SELECT','BUTTON','SUMMARY','A'].includes(event.target.tagName) || event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.key==='ArrowRight') {event.preventDefault();move(page+1);} if (event.key==='ArrowLeft') {event.preventDefault();move(page-1);}
  }}>
    <header className="edu-reader-header"><Link href={returnHref}>← {publication.preview?'Products & Education':'My Library'}</Link><div><span className="edu-eyebrow">UNBOXED READER {publication.preview?' / ADMIN PREVIEW':''}</span><h1>{publication.title}</h1></div><button type="button" onClick={fullscreen}>Full screen</button></header>
    <div className="edu-reader-layout"><div className="edu-reader-panel"><div className="edu-reader-toolbar"><button type="button" onClick={() => move(page-1)} disabled={page<=1}>← Previous</button><label>Page <select value={page} onChange={(event) => move(Number(event.target.value))}>{Array.from({length:publication.pages},(_,index) => <option key={index} value={index+1}>{index+1}</option>)}</select> / {publication.pages}</label><button type="button" onClick={() => move(page+1)} disabled={page>=publication.pages}>Next →</button>
      <button type="button" onClick={() => {setFit('screen');setScale(100);}} aria-pressed={fit==='screen'&&scale===100}>Fit screen</button><button type="button" onClick={() => {setFit('width');setScale(100);}} aria-pressed={fit==='width'&&scale===100}>Fit width</button><button type="button" aria-label="Zoom out" onClick={() => setScale((value) => Math.max(50,value-25))}>−</button><span>{scale}%</span><button aria-label="Zoom in" type="button" onClick={() => setScale((value) => Math.min(250,value+25))}>+</button>
      {publication.printable && <button type="button" onClick={() => window.print()}>Print page</button>}
    </div><div ref={stage} className="edu-reader-stage" tabIndex={0} aria-label={`Reading area, page ${page} of ${publication.pages}`}>
      {error?<div role="alert">{error} <button type="button" onClick={() => setRetry((value) => value+1)}>Retry page</button></div>:!data?<p role="status">Loading page {page}…</p>:<Image width={data.width} height={data.height} unoptimized className={`edu-page-image edu-page-image--${fit}`} style={{'--zoom':scale/100}} src={`data:image/png;base64,${data.image}`} alt={`Publication page ${page}. A text alternative is available below.`} />}
    </div>{data && <details className="edu-transcript"><summary>Text alternative for page {page}</summary><p className="edu-preline">{data.text || 'No selectable text is available on this page. Contact support@unboxedtogether.com for an accessible alternative.'}</p></details>}</div>
    <aside className="edu-reader-notes"><p className="edu-eyebrow">Edition {publication.edition} · {Math.min(100,Math.round(furthest/publication.pages*100))}% read</p>{publication.downloadable && <p><a href={`${base}/download?version=${publication.version}`} onClick={(event) => downloadGuide(event, 'unboxed-together-guide.pdf', slug === freeGuide)}>Download PDF</a></p>}
    {publication.contents?.length>0 && <details><summary>Contents</summary><ol>{publication.contents.map((item,index) => <li key={`${item.page}-${index}`} style={{paddingInlineStart:item.depth*7}}><button type="button" onClick={() => move(item.page)}>{item.title} <span>({item.page})</span></button></li>)}</ol></details>}
    {!publication.preview && <><h2>Private notebook</h2><button type="button" onClick={() => saveMark({bookmarked:!active?.bookmarked})} disabled={saving} aria-pressed={Boolean(active?.bookmarked)}>{active?.bookmarked?'Remove bookmark':'Bookmark this page'}</button><label>Note for page {page}<textarea value={draft} maxLength={8000} rows="4" onChange={(event) => setDraft(event.target.value)} /></label><button type="button" onClick={() => saveMark({note:draft})} disabled={saving}>Save note</button>
      {(marks.some((mark) => mark.bookmarked || mark.note)) && <details><summary>My bookmarks &amp; notes</summary><ul>{marks.filter((mark) => mark.bookmarked || mark.note).sort((first,second) => first.page-second.page).map((mark) => <li key={mark.page}><button type="button" onClick={() => move(mark.page)}>Page {mark.page}{mark.bookmarked?' · Bookmark':''}{mark.note?' · Note':''}</button></li>)}</ul></details>}</>}
    {notice && <p role="status">{notice}</p>}</aside></div>
  </main>;
}

export default function ReaderPage() {
  const router=useRouter();
  const slug=typeof router.query.slug==='string'?router.query.slug:'';
  const version=typeof router.query.version==='string'?router.query.version:'';
  const preview=router.query.preview==='1';
  const base=`/api/education/publication/${slug}`;
  const {data,loading,error}=useMemberData(`${base}/reader?version=${encodeURIComponent(version)}&preview=${preview?'1':'0'}`);
  return <><Head><title>Unboxed Reader | Unboxed Together</title><meta name="robots" content="noindex,nofollow" /></Head>{error?<main className="edu-shell edu-content"><Link href="/members/library">← My Library</Link><h1>Unboxed Reader</h1><p role="alert">{error}</p></main>:loading || !data?<main className="edu-shell edu-content"><p role="status">Opening Unboxed Reader…</p></main>:<Reader slug={slug} key={data.version} publication={data} base={base} returnHref={preview?'/members/admin?tab=education':'/members/library'} />}</>;
}
