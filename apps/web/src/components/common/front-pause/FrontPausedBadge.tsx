import { CirclePause } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';

export default function FrontPausedBadge() {
  const t = useTranslations('issue.pause');
  return (
    <Badge variant="secondary" className="px-1.5 py-0 leading-4">
      <CirclePause aria-hidden />
      {t('paused')}
    </Badge>
  );
}
