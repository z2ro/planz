import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { DialogClose } from '@/components/ui/dialog';

export default function SessionPanelClose() {
  const tCommon = useTranslations('common');
  return (
    <DialogClose asChild>
      <Button
        variant="ghost"
        size="icon"
        className="size-7 text-muted-foreground hover:text-foreground"
        aria-label={tCommon('close')}
        title={tCommon('close')}
      >
        <X />
      </Button>
    </DialogClose>
  );
}
