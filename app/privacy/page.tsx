import type { Metadata } from 'next';
import LegalDocumentPage from '@/components/legal/LegalDocumentPage';
import { getLegalDocument } from '@/lib/legal/documents';

export const metadata: Metadata = {
  title: '개인정보 처리방침',
};

export default async function PrivacyPage() {
  return <LegalDocumentPage document={await getLegalDocument('privacy')} otherHref="/terms" otherLabel="이용약관" />;
}
