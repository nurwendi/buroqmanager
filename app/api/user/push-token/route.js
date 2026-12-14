import { NextResponse } from "next/server";
import { getUserFromRequest, unauthorizedResponse } from "@/lib/api-auth";
import db from "@/lib/db";

export async function POST(request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user) {
      return unauthorizedResponse();
    }

    const body = await request.json();
    const { expoPushToken } = body;

    // It's valid for expoPushToken to be null (if user logs out, we want to clear it)
    if (expoPushToken === undefined) {
      return NextResponse.json({ error: "Token notifikasi tidak dikirim." }, { status: 400 });
    }

    const token = typeof expoPushToken === "string" && expoPushToken.trim() ? expoPushToken.trim() : null;

    // Satu HP = satu token = satu akun. Lepaskan token ini dari akun lain (mis. akun yang sebelumnya
    // login di HP yang sama), agar notifikasi akun lama tidak lagi masuk ke HP ini.
    if (token) {
      await Promise.all([
        db.user.updateMany({
          where: { expoPushToken: token, ...(user.role === "customer" ? {} : { NOT: { id: user.id } }) },
          data: { expoPushToken: null },
        }),
        db.customer.updateMany({
          where: { expoPushToken: token, ...(user.role === "customer" ? { NOT: { id: user.id } } : {}) },
          data: { expoPushToken: null },
        }),
      ]);
    }

    if (user.role === "customer") {
      await db.customer.update({
        where: { id: user.id },
        data: { expoPushToken: token }
      });
    } else {
      // Tech, Agent, Admin, Superadmin, Staff
      await db.user.update({
        where: { id: user.id },
        data: { expoPushToken: token }
      });
    }

    return NextResponse.json({ success: true, message: "Push token updated successfully" });
  } catch (error) {
    console.error("Error updating push token:", error);
    return NextResponse.json({ error: "Terjadi kesalahan di server. Coba lagi beberapa saat." }, { status: 500 });
  }
}
