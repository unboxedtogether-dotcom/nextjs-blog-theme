import Challenge from '../../components/knowledge/Challenge';
import { previewOnly } from '../../utils/knowledge/preview-page';

export const getStaticProps = () => previewOnly();

export default function KnowledgeChallengePage() { return <Challenge />; }
