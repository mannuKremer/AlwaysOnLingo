/**
 * Situations a new chat offers as a start. None names a place or a language, so every one
 * fits every track. A function, not a constant: `$localize` must run after the translations
 * load (main.ts), and a module level list would be read in English at import time.
 */
function allExamples(): string[] {
  return [
    $localize`:@@chat.example_cafe:I start working in a cafe next week`,
    $localize`:@@chat.example_move:I am moving abroad with my wife and two kids`,
    $localize`:@@chat.example_doctor:I need to see a doctor, I have a fever`,
    $localize`:@@chat.example_apartment:I am looking for an apartment to rent`,
    $localize`:@@chat.example_interview:I have a job interview at a tech company`,
    $localize`:@@chat.example_bank:I need to open a bank account`,
    $localize`:@@chat.example_restaurant:I want to order dinner at a restaurant`,
    $localize`:@@chat.example_train:I am traveling by train and need to buy tickets`,
    $localize`:@@chat.example_school:My daughter is starting at a new school`,
    $localize`:@@chat.example_supermarket:I am doing my weekly shopping at the supermarket`,
    $localize`:@@chat.example_football:I want to talk about football with my colleagues`,
    $localize`:@@chat.example_date:I have a first date this weekend`,
    $localize`:@@chat.example_pharmacy:I need cough medicine from the pharmacy`,
    $localize`:@@chat.example_car:My car broke down and I need a mechanic`,
    $localize`:@@chat.example_meeting:I am leading a team meeting at work tomorrow`,
    $localize`:@@chat.example_hotel:I am checking in to a hotel and something is wrong with the room`,
    $localize`:@@chat.example_neighbors:I want to get to know my new neighbors`,
    $localize`:@@chat.example_cooking:I am cooking dinner from a recipe`,
    $localize`:@@chat.example_gym:I just signed up at a gym`,
    $localize`:@@chat.example_wedding:I am invited to a friend's wedding`,
    $localize`:@@chat.example_wallet:I lost my wallet and need to go to the police`,
    $localize`:@@chat.example_haircut:I want a haircut and need to explain what I want`,
    $localize`:@@chat.example_fintech:I am starting a new job at a fintech company`,
    $localize`:@@chat.example_weather:I want to make small talk about the weather`,
  ];
}

/** `count` different examples in random order. `random` is replaced in tests. */
export function pickExamples(count: number, random: () => number = Math.random): string[] {
  return pickFrom(allExamples(), count, random);
}

/** `count` different items of `pool` in random order; reorders `pool` in place. */
export function pickFrom<T>(pool: T[], count: number, random: () => number = Math.random): T[] {
  const picked = Math.min(count, pool.length);
  // The first steps of a Fisher-Yates shuffle: each place takes a random one of the rest.
  for (let i = 0; i < picked; i++) {
    const j = i + Math.floor(random() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, picked);
}
