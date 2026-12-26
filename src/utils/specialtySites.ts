import { sharedCalculatorSpecialty } from './electricalFavorites';

export const specialtySites = {
  eletrica: { label: 'Elétrica', detail: 'Calculadoras, fórmulas e painel', href: 'https://obraengepeletrica.vercel.app/' },
  hidraulica: { label: 'Hidráulica', detail: 'Reservatórios, vazão e tubulação', href: 'https://obraengephidraulica.vercel.app/' },
  automotivo: { label: 'Produtos automotivos', detail: 'Fichas, produtos e diluição', href: 'https://obraengepautomotivo.vercel.app/' },
  engenharia: { label: 'Engenharia e arquitetura', detail: 'Projetos e plantas em 2D e 3D', href: 'https://obraengepengenharia.vercel.app/' },
} as const;

export function specialtyHref(module: string, item?: string): string | null {
  if (module === 'projetos') return specialtySites.engenharia.href;
  if (module === 'estetica' || module.startsWith('estetica:')) return specialtySites.automotivo.href;
  if (module !== 'calculadoras' || !item) return null;
  const specialty = sharedCalculatorSpecialty(item);
  return specialty ? specialtySites[specialty].href : null;
}
