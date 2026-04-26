export type ItemId = 'paper_flower' | 'boat_ticket' | 'hairpin';

export interface ItemDef {
  id: ItemId;
  name: string;
  desc: string;
}

export const ITEMS: Record<ItemId, ItemDef> = {
  paper_flower: { id: 'paper_flower', name: '纸花',   desc: '灰白一朵，卖花婆递的。' },
  boat_ticket:  { id: 'boat_ticket',  name: '船票',   desc: '从石缸黑水里捞出。冷得发硬。' },
  hairpin:      { id: 'hairpin',      name: '发簪',   desc: '极旧的一支。三百年前的女人交托过的。' }
};
