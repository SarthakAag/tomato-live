
import "dotenv/config";
import bcrypt from "bcryptjs";
import { prisma } from "../src/config/database";

async function main(): Promise<void> {
  console.log("Starting Tomato Live database seed...");

  // 1. Create or retrieve restaurant user
  const restaurantPasswordHash = await bcrypt.hash(
    "Restaurant123!",
    12
  );

  const restaurantUser = await prisma.user.upsert({
    where: { email: "restaurant@test.com" },
    update: {
      name: "Tomato Test Restaurant",
      role: "RESTAURANT",
      isActive: true
    },
    create: {
      name: "Tomato Test Restaurant",
      email: "restaurant@test.com",
      passwordHash: restaurantPasswordHash,
      phone: "9876543211",
      role: "RESTAURANT"
    }
  });

  console.log("Restaurant user ready:", restaurantUser.id);

  // 2. Create or retrieve restaurant profile
  const restaurant = await prisma.restaurant.upsert({
    where: { userId: restaurantUser.id },
    update: {
      name: "Tomato Test Restaurant",
      lat: 13.0827,
      lng: 80.2707
    },
    create: {
      userId: restaurantUser.id,
      name: "Tomato Test Restaurant",
      lat: 13.0827,
      lng: 80.2707
    }
  });

  console.log("Restaurant ready:", restaurant.id);

  // 3. Seed menu items
  const menuItems = [
    {
      name: "Veg Burger",
      description: "Fresh vegetable burger",
      price: "120.00"
    },
    {
      name: "Paneer Pizza",
      description: "Pizza topped with paneer",
      price: "250.00"
    },
    {
      name: "French Fries",
      description: "Crispy salted french fries",
      price: "90.00"
    }
  ];

  for (const item of menuItems) {
    const existingItem = await prisma.menuItem.findFirst({
      where: {
        restaurantId: restaurant.id,
        name: item.name
      }
    });

    if (existingItem) {
      await prisma.menuItem.update({
        where: { id: existingItem.id },
        data: {
          description: item.description,
          price: item.price,
          isAvailable: true
        }
      });

      console.log("Updated menu item:", item.name);
    } else {
      const createdItem = await prisma.menuItem.create({
        data: {
          restaurantId: restaurant.id,
          name: item.name,
          description: item.description,
          price: item.price,
          isAvailable: true
        }
      });

      console.log("Created menu item:", createdItem.name);
    }
  }

  // 4. Create or retrieve rider user
  const riderPasswordHash = await bcrypt.hash("Rider123!", 12);

  const riderUser = await prisma.user.upsert({
    where: { email: "rider@test.com" },
    update: {
      name: "Tomato Test Rider",
      passwordHash: riderPasswordHash,
      role: "RIDER",
      isActive: true
    },
    create: {
      name: "Tomato Test Rider",
      email: "rider@test.com",
      passwordHash: riderPasswordHash,
      phone: "9876543212",
      role: "RIDER"
    }
  });

  console.log("Rider user ready:", riderUser.id);

  // 5. Create or retrieve rider profile
  const rider = await prisma.rider.upsert({
    where: { userId: riderUser.id },
    update: {
      status: "AVAILABLE",
      capacity: 2,
      lat: 13.0850,
      lng: 80.2750
    },
    create: {
      userId: riderUser.id,
      status: "AVAILABLE",
      capacity: 2,
      lat: 13.0850,
      lng: 80.2750
    }
  });

  console.log("Rider profile ready:", rider.id);

  // 6. Display seeded data
  console.log("\nDatabase seed completed successfully!");

  console.log("\nRestaurant login:");
  console.log("Email: restaurant@test.com");
  console.log("Password: Restaurant123!");

  console.log("\nRider login:");
  console.log("Email: rider@test.com");
  console.log("Password: Rider123!");
  console.log("Rider ID:", rider.id);

  console.log("\nMenu items:");

  const seededItems = await prisma.menuItem.findMany({
    where: { restaurantId: restaurant.id },
    select: {
      id: true,
      name: true,
      price: true,
      isAvailable: true
    }
  });

  console.table(seededItems);

  console.log("\nRider details:");
  console.table([{
    id: rider.id,
    status: rider.status,
    capacity: rider.capacity,
    lat: rider.lat,
    lng: rider.lng
  }]);
}

main()
  .catch((error: unknown) => {
    console.error("Database seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
