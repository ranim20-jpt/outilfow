"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { CLIENT_ROLES } from "@/lib/constants";

/** Marque les notifications clients comme lues dès que le client les consulte. */
export async function marquerNotificationsClientesLues() {
  const user = await requireUser(CLIENT_ROLES);
  const r = await prisma.notification.updateMany({
    where: { cible: "CLIENT", lue: false },
    data: { lue: true },
  });
  if (r.count > 0) {
    revalidatePath("/", "layout");
    revalidatePath("/notifications");
  }
  return user.id;
}
