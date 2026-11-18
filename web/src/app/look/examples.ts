import { pickFrom } from '../chat/examples';

/** Looks the design panel offers as a start. A function so `$localize` runs after translations load. */
function allLookExamples(): string[] {
  return [
    $localize`:@@look.example_falafel:Falafel frying in deep oil`,
    $localize`:@@look.example_library:A quiet library at night`,
    $localize`:@@look.example_neon:Neon signs of the eighties`,
    $localize`:@@look.example_beach:A beach early in the morning`,
    $localize`:@@look.example_forest:A forest in autumn`,
    $localize`:@@look.example_coffee:Coffee with a lot of milk`,
    $localize`:@@look.example_snow:Snow on the mountains`,
    $localize`:@@look.example_lavender:A field of lavender`,
    $localize`:@@look.example_newspaper:An old newspaper`,
    $localize`:@@look.example_blossom:Cherry blossoms in spring`,
    $localize`:@@look.example_sea:Deep under the sea`,
    $localize`:@@look.example_rain:A rainy city at night`,
  ];
}

export function pickLookExamples(count: number, random: () => number = Math.random): string[] {
  return pickFrom(allLookExamples(), count, random);
}
