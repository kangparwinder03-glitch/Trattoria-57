// Drinks — from the Trattoria 57 drinks list. These categories go to the BAR.
const BAR_CATS=new Set(["Soft Drinks","Beer & Cider","Wine","Prosecco & Spritz","Spirits","Gin","Mixers","Shots","Hot Drinks"]);
const MENU=[
["Soft Drinks",[["Coke · Pint",4.80,""],["Coke · Regular",2.40,""],["Diet Coke · Pint",4.80,""],["Diet Coke · Regular",2.40,""],["Lemonade · Pint",4.80,""],["Lemonade · Regular",2.40,""],["Lime Cordial · Pint",3.00,""],["Lime Cordial · Regular",1.50,""],["Blackcurrant Cordial · Pint",3.00,""],["Blackcurrant Cordial · Regular",1.50,""],["Orange Cordial · Pint",3.00,""],["Orange Cordial · Regular",1.50,""],["Mineral Water",3.50,"Still or sparkling"],["Acqua del Rubinetto",0,"Free"],["Acqua Frizzante",3.50,""],["J2O Orange & Passion Fruit",3.00,""],["J2O Apple & Mango",3.00,""],["J2O Apple & Raspberry",3.00,""],["Fanta",3.00,""],["Appletiser",3.00,""],["Apple Juice",2.80,""],["Fresh Orange",2.80,""],["Ginger Ale",2.50,""],["Lemonade with cordial",0.80,"Cordial topped with lemonade"],["Soda with cordial",0.50,"Cordial topped with soda"]]],
["Beer & Cider",[["Peroni · Pint",6.00,""],["Peroni · Half",3.00,""],["Peroni · Bottle",4.20,""],["Gluten Free Peroni · Bottle",4.20,""],["Peroni 0.0% · Bottle",3.90,"Alcohol free"],
 ["Moretti · Bottle",4.20,""],["Magners Cider · Bottle",5.90,""],["Fruity Cider · Bottle",5.50,""],["Black Sheep Bitter · Bottle",4.90,""],["Lemonade top for beer",0,"Shandy · free"],["Soda top for beer",0,"Free"]]],
["Wine",[["House Red · 1 Ltr",24.90,"Montepulciano d'Abruzzo"],["House Red · 1/2 Ltr",12.50,"Montepulciano d'Abruzzo"],
 ["House White · 1 Ltr",24.90,"Pinot Grigio, medium dry"],["House White · 1/2 Ltr",12.50,"Pinot Grigio, medium dry"],
 ["House Rosé · 1 Ltr",24.90,"Blush, medium dry"],["House Rosé · 1/2 Ltr",12.50,"Blush, medium dry"],
 ["Trebbiano (white) · 250ml",7.80,""],["Trebbiano (white) · 125ml",3.90,""],["Rosata Veneto Blush (rosé) · 250ml",7.80,""],["Rosata Veneto Blush (rosé) · 125ml",3.90,""],
 ["Montepulciano d'Abruzzo (red) · 250ml",7.80,""],["Montepulciano d'Abruzzo (red) · 125ml",3.90,""],["Add lemonade to wine",0.80,"Spritzer"],["Add soda to wine",0.50,""]]],
["Prosecco & Spritz",[["Small White Prosecco",7.90,""],["Small Rosé Prosecco",7.90,""],["Aperol Spritz",8.90,""]]],
["Spirits",[["Famous Grouse · Single",4.20,""],["Famous Grouse · Double",7.90,""],["Jameson · Single",4.00,""],["Jameson · Double",7.90,""],["Bells · Single",3.90,""],["Bells · Double",7.60,""],["Spiced Rum · Single",3.90,""],["Spiced Rum · Double",7.10,""],["Captain Morgan's · Single",3.90,""],["Captain Morgan's · Double",7.10,""],["Smirnoff · Single",3.80,""],["Smirnoff · Double",7.00,""],["Gordon's · Single",3.80,""],["Gordon's · Double",7.40,""],["Bacardi · Single",3.80,""],["Bacardi · Double",7.00,""],["Lamb's · Single",3.80,""],["Lamb's · Double",7.00,""],["Southern Comfort · Single",3.80,""],["Southern Comfort · Double",7.00,""],["Jack Daniel's · Single",3.80,""],["Jack Daniel's · Double",7.00,""],["Archers · Single",3.50,""],["Archers · Double",6.50,""],["Malibu · Single",3.50,""],["Malibu · Double",6.50,""],["Martini · Single",3.50,""],["Martini · Double",6.50,""],["Disaronno · Single",3.50,""],["Disaronno · Double",6.50,""]]],
["Gin",[["Malfy Flavours · Single",4.50,""],["Malfy Flavours · Double",7.70,""],["Whitley Neill · Single",4.30,""],["Whitley Neill · Double",7.60,""],["Tanqueray Flavours · Single",4.30,""],["Tanqueray Flavours · Double",7.60,""],["Bombay Flavours · Single",4.20,""],["Bombay Flavours · Double",7.50,""],["Gordon's Flavours · Single",4.00,""],["Gordon's Flavours · Double",7.90,""],["Premium Gin · Single",3.80,"From £3.80 — see gin bar"],["Premium Gin · Double",7.00,"From £7.00 — see gin bar"]]],
["Mixers",[["Tonic",2.50,""],["Slimline Tonic",2.50,""],["Coke (mixer)",0.90,""],["Diet Coke (mixer)",0.90,""],["Lemonade (mixer)",0.90,""],["Diet Lemonade (mixer)",0.90,""],["Soda (mixer)",0.50,""]]],
["Shots",[["Baby Guinness",3.90,""],["Tequila",3.50,""],["Jäger",3.50,""],["Disaronno shot",3.50,""],["Tia Maria",3.50,""],["Limoncello",3.00,""],["Sambuca",3.00,""],["Baileys",3.00,""]]],
["Hot Drinks",[["Liqueur Coffee",7.30,""],["Espresso",3.50,""],["Latte",3.50,""],["Flat White",3.50,""],["Cappuccino",3.50,""],["White Coffee",3.10,""],["Americano",3.00,""],["Black Coffee",2.50,""],["Tea",2.80,""],["Milk",2.00,"Glass"]]],
["Specials",[]],
["Deals",[]],
["Starters",[
["Antipasto Misto",11.90,"Mixed hors d'oeuvres, parmesan & olives"],["Polpette della Casa",9.00,"Homemade meatballs, tomato, garlic, white sauce & mozzarella"],
["Cocktail di Gamberetti",9.00,"Prawn cocktail"],["Melone Fresco",6.50,"Fresh melon with seasonal fruit"],["Melone & Prosciutto",9.50,"Melon & Parma ham"],
["Pasticcio de Fegato",9.50,"Chicken liver pâté, cranberry sauce, toast"],["Brie Fritto",9.50,"Deep fried brie, cranberry sauce"],
["Salmone Affumicato",10.90,"Smoked salmon with prawns in Marie Rose"],["Costolette di Maiale in Salsa",9.90,"Barbecue spare ribs"],
["Alette di Pollo in Salsa",8.50,"Chicken wings in barbecue sauce"],["Funghi all'Aglio",8.50,"Mushrooms in creamy white garlic sauce"],
["Funghi Andreas",8.50,"Deep fried mushrooms, garlic mayo"],["Calamari Fritti",9.50,"Deep fried calamari, tartar sauce"],
["Gamberetti alla Diavola (Hot)",9.90,"Prawns, tomato, onion, peppers, chilli, garlic"],["Gamberoni in Tempura",10.90,"King prawns in tempura, sweet chilli"],
["Sardine Fritte",9.90,"Deep fried sardines, tartar sauce"],["Bruschetta Classica",6.50,"Tomato, basil & mozzarella"],
["Bruschetta Ezios",7.50,"Fresh tomato, olive oil, garlic, basil, parmesan"],["Bruschetta Diavola",7.50,"Tomato, basil, mozzarella & hot salami"]]],
["Garlic Pizzas",[
["Pizza all'Aglio",7.50,"Garlic · 12\""],["Pizza all'Aglio e Pomodoro",7.90,"Garlic & tomato"],["Pizza all'Aglio e Mozzarella",8.50,"Garlic & mozzarella"],
["Pizza Messicana",8.50,"Garlic, tomato, onion & chilli"]]],
["Pizza",[
["Calzone",13.90,"Tomato, cheese, ham & mushrooms"],["Calzone Kiev",14.90,"Cheese, chicken, garlic butter, cottage cheese, mushrooms"],
["Pizza Funghi",11.50,"Mozzarella, tomato & mushrooms"],["Pizza Prosciutto",12.50,"Mozzarella, tomato & ham"],["Pizza Marinara",14.90,"Mozzarella, tomato & seafood"],
["Pizza Diavola",12.90,"Mozzarella, tomato & hot salami"],["Pizza Garibaldi",13.90,"Hot salami, onion & peppers"],["Pizza Margherita",11.50,"Mozzarella & tomato"],
["Pizza Capricciosa",12.90,"Mushrooms & ham"],["Pizza Hawaiana",12.90,"Ham & pineapple"],["Pizza House Special",15.90,"Peppers, onions, ham, salami, mushrooms, seafood"],
["Pizza 4 Formaggi",13.90,"Mozzarella, parmesan, dolce latte, stilton"],["Pizza Vegetariana",12.90,"Courgettes, onion, peppers, olives, sweetcorn, mushrooms"],
["Pizza Trastevere",14.90,"Stilton & Parma ham"],["Pizza 4 Stagioni",14.50,"Ham, mushrooms, olives & artichokes"],["Pizza Vulcano",13.90,"Wurstel, bacon & chilli"],
["Extra Vegetables (pizza)",1.50,""],["Extra Meat (pizza)",2.00,""],["Extra Fish (pizza)",2.50,""],["Gluten free pizza base",2.00,""]]],
["Pasta",[
["Spaghetti Mario's",13.90,"Onions, courgettes, prawns, garlic, white wine, tomato"],["Spaghetti Carbonara",12.90,"Bacon, egg, cream & black pepper"],
["Spaghetti Bolognese",11.90,"Bolognese sauce"],["Spaghetti Amatriciana",12.90,"Bacon, onion & tomato"],["Linguine Marinara",14.90,"Seafood, white wine, tomato & garlic"],
["Tortellini House Special",13.90,"Ragu, salami, ham, mushrooms, chilli"],["Penne Napoli",10.90,"Tomato & basil"],["Penne Mascarpone",13.50,"Mascarpone, Parma ham & chilli"],
["Tagliatelle Stilton",13.90,"Creamy stilton sauce"],["Tagliatelle Mare e Monti",13.90,"Tomato, prawns, mushrooms, cream"],["Linguine al Salmone",13.90,"Smoked salmon, onion, cream"],
["Lasagna Vegetariana",12.90,"Vegetarian lasagne"],["Lasagna",13.50,""],["Cannelloni",13.50,""],["Cannelloni Contadina",13.50,"Ricotta & spinach"],
["Tortellini alla Panna",13.90,"Cream, ham & mushrooms"],
["Extra Meat (pasta)",2.00,""],["Extra Vegetables (pasta)",1.50,""]]],
["Risotto",[
["Risotto al Salmone",14.50,"Smoked salmon, prawns, courgettes, cream"],["Risotto Formaggio & Prosciutto",14.90,"Parmesan, stilton, crispy Parma ham"],
["Risotto alla Panna",13.90,"Cream, ham & mushrooms"],["Risotto Marinara",15.90,"Seafood, white wine, tomato & garlic"]]],
["Poultry",[
["Pollo alla Panna",18.90,"Onions, mushrooms, wine & cream"],["Pollo alla Cacciatora",18.90,"Mushrooms, onions, tomato, wine, herbs"],
["Pollo Principessa",18.90,"White wine, cream, asparagus tips"],["Pollo Diavola (Hot)",18.90,"Tomato, onion, pepper, chilli"],
["Pollo al Pepe",18.90,"Black pepper, cream & brandy"],["Pollo Corso",18.90,"White wine, tomato, olive, mushroom"],["Pollo alla Strogonoff",19.90,"Paprika, mushrooms, cream, brandy · rice"]]],
["Meat",[
["Lamb Shank",25.90,"Red wine, rosemary & gravy · mash"],["Filetto alla Strogonoff",29.90,"Fillet, paprika, mushrooms, cream · rice"],
["Fracosta di Bue",27.90,"12oz sirloin steak"],["Filetto di Bue Extra Mature",29.90,"10oz fillet steak"]]],
["Fish",[
["Scampi alla Panna",19.90,"Butter, cream, mushrooms, brandy · rice"],["Scampi alla Provinciale",19.90,"Tomato, garlic, white wine · rice"],
["Scampi Pernod",19.90,"Cream, mustard & Pernod · rice"],["Scampi Fritti",14.90,"Breaded scampi, tartar, fries"],
["Salmone Aurora",20.90,"Salmon, prawns, cream, tomato"],["Salmone Navona",20.90,"Salmon, white wine, asparagus cream"]]],
["Sides",[
["Italian style courgettes",4.50,""],["2 Veg of the Day & Potatoes",3.00,""],["Salad",3.90,"Mixed, green or tomato"],["Fries",3.50,""],["Bowl of Olives",4.50,""]]],
["Sauces & Extras",[
["Sauce: Pepe",3.00,""],["Sauce: Pizzaiola",3.00,""],["Sauce: Diana",3.00,""],["Sauce: Rossini",3.00,""],["Sauce: All'Aglio",3.00,""],
["Sauce: Stilton",3.00,""],["Sauce: Panna",3.00,""],["Maionese all'Aglio",1.50,"Garlic mayo dip"],["Pomodoro dip",1.50,"Tomato dip"]]],
["Children",[
["Kids Pizza or Pasta",8.90,"Includes ice cream"],["Kids Chicken Nuggets & Fries",8.90,"Includes ice cream"],["Kids Fish Fingers & Fries",8.90,"Includes ice cream"],
["Kids Mozzarella Sticks & Fries",8.90,"Includes ice cream"],["Kids Chicken Strips & Fries",8.90,"Includes ice cream"]]],
["Desserts",[
["Tiramisù",7.50,""],["Sticky Toffee Pudding",7.50,""],["Lemon Sorbet",6.90,""],["Coppa",6.90,""],
["Chocolate Cake",6.90,""],["Cheesecake",6.90,""],["Profiteroles",6.90,""],
["Ice Cream · 2 scoops",3.00,"Add the flavours in a note"],["Ice Cream · 3 scoops",4.50,"Add the flavours in a note"],["Sorbet · 3 scoops",5.50,""],
["Affogato",4.50,"Vanilla ice cream served with a shot of espresso"],["Affogato with a spirit",6.90,"Add the spirit in a note"]]]
];

// ---- every pasta dish also comes as a smaller starter (£8.90), listed under "Starter pastas" after the normal starters ----
// the name carries "(Starter)" so the kitchen ticket, kitchen screen and bill all say it's the small portion
const STARTER_SIZE=" (Starter)",STARTER_PASTA_P=8.90;
const pastaStarterOf=n=>{const m=String(n).match(/^(.*) \(Starter\)$/);return m&&(MENU.find(c=>c[0]==="Pasta")||[0,[]])[1].some(x=>x[0]===m[1])?m[1]:""};
(()=>{const st=MENU.find(c=>c[0]==="Starters"),pa=MENU.find(c=>c[0]==="Pasta");
  pa[1].forEach(([n,,d])=>st[1].push([n+STARTER_SIZE,STARTER_PASTA_P,"Smaller portion"+(d?" · "+d:"")]))})();
