import '../styles/fonts.css';
import '../styles/globals.css';
import '../styles/education.css';
import Head from 'next/head';
import localFont from 'next/font/local';
import { AuthProvider } from '../components/auth/AuthProvider';

import Analytics from '../components/Analytics';

// Brand fonts are kept in this project so a build never depends on Google Fonts.
// Only the Latin files are preloaded; styles/fonts.css holds the other alphabets,
// which are listed first so their characters are not caught by the Arial fallback.
const montserrat = localFont({
  src: '../styles/fonts/montserrat-latin.woff2',
  weight: '700 800',
  style: 'normal',
  display: 'swap',
});
const sourceSans = localFont({
  src: '../styles/fonts/source-sans-3-latin.woff2',
  weight: '400 700',
  style: 'normal',
  display: 'swap',
});
const fontVariables = `:root{--font-montserrat:'Brand Montserrat Extended',${montserrat.style.fontFamily};--font-source-sans:'Brand Source Sans Extended',${sourceSans.style.fontFamily}}`;

function MyApp({ Component, pageProps }) {
  return <AuthProvider><Head><style key="brand-fonts" dangerouslySetInnerHTML={{ __html: fontVariables }} /></Head><Component {...pageProps} /><Analytics /></AuthProvider>;
}

export default MyApp;
