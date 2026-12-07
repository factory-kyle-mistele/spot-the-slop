/**
 * A score as a whole percent of the most a player could score, which is every card dealt to them answered right. Cards
 * not answered yet count against it, so 1 right out of 20 is 5%, not 100%.
 */
export const percentOf = (score: number, total: number) => (total === 0 ? 0 : Math.round((score / total) * 100));
