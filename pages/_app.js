import '../styles/globals.css';
import '../styles/education.css';
import { AuthProvider } from '../components/auth/AuthProvider';

import Analytics from '../components/Analytics';

function MyApp({ Component, pageProps }) {
  return <AuthProvider><Component {...pageProps} /><Analytics /></AuthProvider>;
}

export default MyApp;
