import type { Metadata } from 'next';
import { VisualEffectsStudio } from '@/components/visual-effects-studio';
import { ConsoleShell } from '@/components/console-shell';

export const metadata: Metadata = {
  title: 'Visual Effects Studio · OpenRGD',
  description: 'Studio di matching fra eventi robotici e scene luminose — anteprima locale non attuativa',
};

export default function VisualEffectsPage() {
  return process.env.NEXT_PUBLIC_RGD_VISUAL_LAB==='1' ? <VisualEffectsStudio /> : <ConsoleShell section="visual-effects" />;
}
