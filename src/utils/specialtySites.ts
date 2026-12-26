import { sharedCalculatorSpecialty } from './electricalFavorites';

export const specialtySites = {
  eletrica: { label: 'Obra Elétrica', detail: 'Calculadoras, fórmulas e painel', href: 'https://obraeletrica.vercel.app/' },
  hidraulica: { label: 'Obra Hidráulica', detail: 'Reservatórios, vazão e tubulação', href: 'https://obrahidraulica.vercel.app/' },
  automotivo: { label: 'Obra Automotivo', detail: 'Fichas, produtos e diluição', href: 'https://obraautomotivo.vercel.app/' },
  engenharia: { label: 'Obra Engenharia', detail: 'Projetos e plantas em 2D e 3D', href: 'https://obraengenharia.vercel.app/' },
} as const;

export function specialtyHref(module: string, item?: string): string | null {
  if (module === 'projetos') return specialtySites.engenharia.href;
  if (module === 'estetica' || module.startsWith('estetica:')) return specialtySites.automotivo.href;
  if (module !== 'calculadoras' || !item) return null;
  const specialty = sharedCalculatorSpecialty(item);
  return specialty ? specialtySites[specialty].href : null;
}
