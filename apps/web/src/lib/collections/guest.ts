export const guestMenu = {coffee:"Café",bread:"Pan dulce",lunch:"Desayuno"} as const;
export type GuestConcept = keyof typeof guestMenu;
export type GuestOrder = {
  id:string;
  concept:GuestConcept;
  stage:"open"|"deposited"|"received"|"completed";
  expiresAt:number;
  quote:{principal:string;operator:string;escrow:string;total:string;rate:string};
  simulation:true;
};
export const guestId = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export const guestPath = "/collections/demo";
