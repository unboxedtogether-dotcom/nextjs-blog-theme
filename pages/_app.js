import '../styles/globals.css';
import '../styles/education.css';
import Head from 'next/head';
import { Montserrat, Source_Sans_3 } from 'next/font/google';
import { AuthProvider } from '../components/auth/AuthProvider';

import Analytics from '../components/Analytics';

// Brand fonts, downloaded at build time and served from this site. Only the
// Latin files are preloaded; other alphabets load when a page uses them.
const montserrat = Montserrat({ subsets: ['latin'], weight: ['700', '800'], display: 'swap' });
const sourceSans = Source_Sans_3({ subsets: ['latin'], weight: ['400', '500', '600', '700'], display: 'swap' });
const fontVariables = `:root{--font-montserrat:${montserrat.style.fontFamily};--font-source-sans:${sourceSans.style.fontFamily}}`;

function MyApp({ Component, pageProps }) {
  return <AuthProvider><Head><style key="brand-fonts" dangerouslySetInnerHTML={{ __html: fontVariables }} /></Head><Component {...pageProps} /><Analytics /></AuthProvider>;
}

export default MyApp;
