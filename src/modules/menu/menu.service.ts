
import { prisma } from "../../config/database";

export async function getRestaurantMenu(
  restaurantId: string
) {
  const restaurant = await prisma.restaurant.findUnique({
    where: {
      id: restaurantId
    },
    select: {
      id: true,
      name: true,
      lat: true,
      lng: true
    }
  });

  if (!restaurant) {
    return null;
  }

  const items = await prisma.menuItem.findMany({
    where: {
      restaurantId,
      isAvailable: true
    },
    select: {
      id: true,
      name: true,
      description: true,
      price: true,
      isAvailable: true
    },
    orderBy: {
      name: "asc"
    }
  });

  return {
    restaurant,
    items
  };
}
