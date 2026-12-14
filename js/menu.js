// Past Till menu. Prices are in pesos.
// Sold-out status is stored in the database (menu collection) and
// toggled from the Admin page, so you don't need to edit it here.
window.MENU = {
  food: [
    { id: "chicken-pastil", code: "1-A", name: "Chicken Pastil", price: 30,
      desc: "Sweet Chicken Pastil with rice", spicy: true, egg: true },
    { id: "pork-pastil", code: "1-B", name: "Pork Pastil", price: 40,
      desc: "Sweet Pork Pastil with rice", spicy: true, egg: true },
    { id: "beef-pastil", code: "1-C", name: "Beef Pastil", price: 50,
      desc: "Sweet Beef Pastil with rice", spicy: true, egg: true },
    { id: "bangus-pastil", code: "1-D", name: "Bangus Pastil", price: 30,
      desc: "Sweet Boneless Bangus Pastil with rice", spicy: true, egg: true },
    { id: "pastil-overload", code: "2-A", name: "Pastil Overload", price: 160,
      desc: "Sweet Chicken, Pork, Beef & Boneless Bangus pastil + 3 rice, 3 lumpiang shanghai, 2 pork barbecue, 2 fried eggs",
      spicy: true, egg: false }
  ],
  drinks: [
    { id: "lemonade", name: "Lemonade", desc: "Fresh and citrusy, poured over ice.", sizes: [20, 30, 35] },
    { id: "classic-milk-tea", name: "Classic Milk Tea", desc: "Chilled and refreshing, made to order.", sizes: [30, 40, 50] },
    { id: "okinawa-milk-tea", name: "Okinawa Milk Tea", desc: "Chilled and refreshing, made to order.", sizes: [32, 42, 52] },
    { id: "wintermelon-milk-tea", name: "Wintermelon Milk Tea", desc: "Chilled and refreshing, made to order.", sizes: [30, 40, 50] },
    { id: "blue-lemonade", name: "Blue Lemonade", desc: "Chilled and refreshing, made to order.", sizes: [25, 35, 40] },
    { id: "iced-tea", name: "Iced Tea", desc: "Chilled and refreshing, made to order.", sizes: [15, 25, 30] }
  ],
  sizeLabels: ["Small 12oz", "Medium 16oz", "Large 22oz"],
  sizeShort: ["Small", "Medium", "Large"],
  eggPrice: 10
};
