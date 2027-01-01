import { useEffect, useRef, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/router';
import { useMemberData } from '../../../utils/use-member-data';
import { educationRequest, freeGuide, useEducation } from '../../../components/education/Publications';
import { downloadGuide } from '../../../utils/analytics.mjs';

const icons = {
  back: 'M20 12H4m7-7-7 7 7 7',
  previous: 'm15 6-6 6 6 6',
  next: 'm9 6 6 6-6 6',
  contents: 'M4 6h.2M8 6h12M4 12h.2M8 12h12M4 18h.2M8 18h12',
  bookmark: 'M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4z',
  settings: 'M3 7h5m4 0h9M3 17h10m4 0h4M8 5h4v4H8zM13 15h4v4h-4z',
  close: 'M6 6l12 12M6 18 18 6',
  expand: 'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',
};
function Icon({name, fill=false}) {
  return <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" fill={fill?'currentColor':'none'}><path d={icons[name]} /></svg>;
}

function Panel({title, onClose, children}) {
  const dialog=useRef(null);
  useEffect(() => {
    const element=dialog.current;
    element.showModal();
    return () => element.close();
  },[]);
  return <dialog className="reader-drawer" aria-labelledby="reader-drawer-title" ref={dialog}
    onCancel={onClose} onClick={(event)=>{ if(event.target===dialog.current) onClose(); }}>
    <div className="reader-sheet">
      <div className="reader-sheet-top"><h2 id="reader-drawer-title">{title}</h2>
        <button type="button" aria-label="Close panel" onClick={onClose}><Icon name="close" /></button>
      </div>
      <div className="reader-sheet-body">{children}</div>
    </div>
  </dialog>;
}

function Contents({publication, page, move}) {
  const [filter,setFilter]=useState('');
  const items=publication.contents || [];
  const shown=items.filter(item=>item.title.toLowerCase().includes(filter.toLowerCase().trim()));
  return <>
    <form className="reader-row" onSubmit={event=>{event.preventDefault();move(Number(event.currentTarget.elements.jump.value));}}>
      <label htmlFor="jump">Go to page</label>
      <input required type="number" inputMode="numeric" id="jump" name="jump" min={1} max={publication.pages} defaultValue={page} />
      <span>of {publication.pages}</span><button className="reader-primary" type="submit">Go</button>
    </form>
    {items.length>8 && <label>Find a section<input type="search" value={filter} onChange={event=>setFilter(event.target.value)} /></label>}
    {items.length>0 && shown.length===0 && <p>No matching sections. Try a different word.</p>}
    <ol className="reader-entries">{shown.map((item,index)=><li key={index}>
      <button type="button" className={item.depth?'reader-child':''} aria-current={item.page===page?'page':undefined} onClick={()=>move(item.page)}>
        <span>{item.title}</span><span>{item.page}</span>
      </button>
    </li>)}</ol>
  </>;
}

function PageLinks({links,move,contents}) {
  return (links || []).map(({rect:[x,y,w,h],page,href},index)=>{
    const style={left:x*100+'%',top:y*100+'%',width:w*100+'%',height:h*100+'%'};
    if(page) {
      const title=contents?.find(item=>item.page===page)?.title;
      return <button type="button" key={index} className="reader-hotspot" style={style} onClick={()=>move(page)}
        aria-label={title?'Open '+title+', page '+page:'Go to page '+page} />;
    }
    return href?.startsWith('https://') ? <a key={index} className="reader-hotspot" style={style} href={href}
      target="_blank" referrerPolicy="no-referrer" rel="noopener noreferrer" aria-label={'Open '+new URL(href).hostname+' in a new tab'} /> : null;
  });
}

export function Reader({publication,base,returnHref,slug}) {
  const [page,setPage]=useState(publication.state?.page || 1);
  const [furthest,setFurthest]=useState(publication.state?.furthest || 0);
  const [scale,setScale]=useState(100);
  const [fit,setFit]=useState('screen');
  const [marks,setMarks]=useState(publication.marks || []);
  const [drafts,setDrafts]=useState({});
  const [notice,setNotice]=useState('');
  const [retry,setRetry]=useState(0);
  const [saving,setSaving]=useState(false);
  const [panel,setPanel]=useState('');
  const [hidden,setHidden]=useState(false);
  const [full,setFull]=useState(false);
  const screen=useRef(null);
  const stage=useRef(null);
  const {data,error}=useEducation(`${base}/page?version=${publication.version}&page=${page}&preview=${publication.preview?'1':'0'}&retry=${retry}`);
  const active=marks.find(mark=>mark.page===page);
  const draft=drafts[page] ?? active?.note ?? '';
  const unsaved=Object.keys(drafts).length>0;
  const close=()=>setPanel('');
  const move=(next)=>{
    if(!Number.isInteger(next) || next<1 || next>publication.pages || saving) return;
    close();
    setPage(next);setNotice('');
    stage.current?.scrollTo(0,0);
  };
  useEffect(()=>{
    if(!unsaved) return;
    const warn=(event)=>{event.preventDefault();event.returnValue='';};
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[unsaved]);
  useEffect(()=>{
    const update=()=>setFull(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange',update);
    return ()=>document.removeEventListener('fullscreenchange',update);
  },[]);
  useEffect(()=>{
    if(!data || publication.preview) return;
    let current=true;
    educationRequest(`${base}/save?version=${publication.version}&page=${page}`,{}).then(()=>{
      if(current) setFurthest(previous=>Math.max(previous,page));
    }).catch(()=>{if(current) setNotice('Reading position could not be saved.');});
    return ()=>{current=false;};
  },[base,publication.version,publication.preview,page,data]);
  const saveMark=async change=>{
    if(saving || publication.preview) return;
    setNotice('');setSaving(true);
    try {
      await educationRequest(`${base}/save?version=${publication.version}&page=${page}`,change);
      setMarks(previous=>[...previous.filter(mark=>mark.page!==page),{...active,...change,page}]);
      if('note' in change) setDrafts(previous=>{const next={...previous};delete next[page];return next;});
      setNotice('Saved privately.');
    } catch(failure) {setNotice(failure.message);} finally {setSaving(false);}
  };
  const fullscreen=async()=>{
    close();
    try {
      if(document.fullscreenElement) await document.exitFullscreen();
      else if(screen.current?.requestFullscreen) await screen.current.requestFullscreen();
      else setHidden(true);
    } catch {setHidden(true);}
  };
  const notebook=[...new Set([...marks.filter(m=>m.bookmarked||m.note).map(m=>m.page),...Object.keys(drafts).map(Number)])].sort((a,b)=>a-b);
  const back=publication.preview?'Products & Education':'My Library';
  const panelNames={contents:'Contents',notes:'Bookmarks and notes',tools:'Reading tools',text:'Page '+page+' in text'};
  const open=key=>{setPanel(key);setNotice('');};
  const zoom=value=>setScale(Math.min(250,Math.max(50,value)));
  return <main ref={screen} className={'edu-reader'+(publication.printable?'':' edu-no-print')} onKeyDown={event=>{
    if(panel || event.altKey || event.metaKey || event.ctrlKey || ['INPUT','TEXTAREA','SELECT'].includes(event.target.tagName)) return;
    if(event.key==='Escape') setHidden(false);
    if(event.key==='ArrowRight' || event.key==='ArrowLeft'){
      event.preventDefault();
      move(page+(event.key==='ArrowRight'?1:-1));
    }
  }}>
    {!hidden?<header className="reader-bar">
      <Link href={returnHref} aria-label={'Back to '+back} title={'Back to '+back}
        onClick={event=>{if(unsaved && !window.confirm('Leave without saving your note changes?')) event.preventDefault();}}><Icon name="back"/><span className="reader-wide">{back}</span></Link>
      <h1>{publication.preview?'Preview · ':''}{publication.title}</h1>
      <button type="button" aria-label="Contents" title="Contents" onClick={()=>open('contents')}><Icon name="contents"/><span className="reader-wide">Contents</span></button>
      <div className="reader-pager">
        <button type="button" aria-label="Previous page" disabled={page===1||saving} onClick={()=>move(page-1)}><Icon name="previous"/></button>
        <button type="button" aria-label={'Go to page, page '+page+' of '+publication.pages} onClick={()=>open('contents')}>{page}<span> / {publication.pages}</span></button>
        <button type="button" aria-label="Next page" disabled={page===publication.pages||saving} onClick={()=>move(page+1)}><Icon name="next"/></button>
      </div>
      {!publication.preview && <button type="button" title="Bookmarks and notes" aria-label="Bookmarks and notes" onClick={()=>open('notes')}><Icon name="bookmark" fill={Boolean(active?.bookmarked)}/><span className="reader-wide">Notes</span>{unsaved&&<i aria-label="Unsaved notes"/>}</button>}
      <button type="button" aria-label="Reading tools" title="Reading tools" onClick={()=>open('tools')}><Icon name="settings"/><span className="reader-wide">Tools</span></button>
    </header>:<button type="button" className="reader-reveal" aria-label="Show toolbar" onClick={()=>setHidden(false)}><Icon name="contents"/></button>}
    <div ref={stage} className="edu-reader-stage" tabIndex={0} aria-label={'Reading area, page '+page+' of '+publication.pages}>
      <span className="sr-only" role="status">Page {page} of {publication.pages}</span>
      {error?<div role="alert">{error} <button type="button" onClick={()=>setRetry(v=>v+1)}>Retry page</button></div>:!data?
        <p role="status">Loading page {page}…</p>:
        <div className={'reader-paper reader-paper--'+fit} style={{'--zoom':scale/100,'--ratio':data.width/data.height}}>
          <Image width={data.width} height={data.height} unoptimized className="edu-page-image" src={'data:image/png;base64,'+data.image}
            alt={'Page '+page+'. Open Reading tools for the text alternative.'} />
          <PageLinks links={data.links} move={move} contents={publication.contents}/>
        </div>}
    </div>
    {!panel && notice && <button type="button" role="status" className="reader-status" onClick={()=>setNotice('')}>{notice}</button>}
    {panel && <Panel key={panel} title={panelNames[panel]} onClose={close}>
      {panel==='contents' && <Contents publication={publication} page={page} move={move}/>}
      {panel==='tools' && <>
        <p><strong>{publication.title}</strong></p>
        <p>Edition {publication.edition} · {publication.preview?'Admin preview':Math.min(100,Math.round(furthest/publication.pages*100))+'% read'}</p>
        <div className="reader-row">{['screen','width'].map(mode=><button type="button" key={mode} aria-pressed={fit===mode&&scale===100} onClick={()=>{setFit(mode);setScale(100);close();}}>{mode==='screen'?'Fit page':'Fit width'}</button>)}</div>
        <div className="reader-row"><button type="button" aria-label="Zoom out" disabled={scale<=50} onClick={()=>zoom(scale-25)}>−</button><span aria-live="polite">{scale}%</span><button type="button" aria-label="Zoom in" disabled={scale>=250} onClick={()=>zoom(scale+25)}>+</button></div>
        <button type="button" onClick={fullscreen}><Icon name="expand"/>{full?'Exit full screen':'Full screen'}</button>
        <button type="button" onClick={()=>{setHidden(true);close();}}>Hide toolbar</button>
        <button type="button" disabled={!data} onClick={()=>open('text')}>Read page as text</button>
        {publication.downloadable && !publication.preview && <a href={base+'/download?version='+publication.version} onClick={event=>downloadGuide(event,'unboxed-together-guide.pdf',slug===freeGuide)}>Download PDF</a>}
        {publication.printable && <button type="button" onClick={()=>{close();requestAnimationFrame(()=>window.print());}}>Print page</button>}
      </>}
      {panel==='text' && <p className="edu-preline">{data?.text || 'Contact support@unboxedtogether.com for a text alternative to this page.'}</p>}
      {panel==='notes' && !publication.preview && <>
        <button type="button" onClick={()=>saveMark({bookmarked:!active?.bookmarked})} disabled={saving} aria-pressed={Boolean(active?.bookmarked)}>{active?.bookmarked?'Remove bookmark':'Bookmark this page'}</button>
        <label>Private note for page {page}
          <textarea disabled={saving} rows={5} maxLength={8000} value={draft} onChange={event=>{
            const value=event.target.value;
            setNotice('');
            setDrafts(previous=>{
              const next={...previous};
              if(value===(active?.note||'')) delete next[page]; else next[page]=value;
              return next;
            });
          }} />
        </label>
        <button type="button" className="reader-primary" onClick={()=>saveMark({note:draft})} disabled={saving||drafts[page]===undefined}>Save note</button>
        {notebook.length>0 && <><h3>Saved pages and drafts</h3><ul className="reader-entries">{notebook.map(number=><li key={number}><button type="button" onClick={()=>move(number)}>Page {number}<span>{drafts[number]!==undefined?'Unsaved note':marks.find(mark=>mark.page===number)?.bookmarked?'Bookmark':'Note'}</span></button></li>)}</ul></>}
      </>}
      {notice && <p role="status">{notice}</p>}
    </Panel>}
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
