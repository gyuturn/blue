import type { Metadata } from 'next';
import LegalDocumentPage from '@/components/legal/LegalDocumentPage';
import { getLegalDocument } from '@/lib/legal/documents';

export const metadata: Metadata = {
  title: '이용약관',
};

export default async function TermsPage() {
  return <LegalDocumentPage document={await getLegalDocument('terms')} otherHref="/privacy" otherLabel="개인정보 처리방침" />;
}
