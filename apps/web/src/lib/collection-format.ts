export function formatCollectionMxn(value:string) {
  const [whole,fraction=""]=value.split(".");
  return `${new Intl.NumberFormat("es-MX").format(BigInt(whole))}.${fraction.padEnd(2,"0")}`;
}
