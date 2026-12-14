import { NextResponse } from "next/server";
import { getUserFromRequest, unauthorizedResponse } from "@/lib/api-auth";

export async function GET(request) {
  const user = await getUserFromRequest(request);

  if (!user) {
    return unauthorizedResponse();
  }

  const db = (await import("@/lib/db")).default;
  let freshUser = null;

  if (user.role === "customer") {
    const customer = await db.customer.findUnique({
      where: { id: user.id },
    });
    if (customer) {
      freshUser = {
        id: customer.id,
        username: customer.customerId,
        pppoeUsername: customer.username,
        fullName: customer.name,
        role: "customer",
        ownerId: customer.ownerId,
        language: customer.language,
        avatar: customer.avatar,
      };
    }
  } else {
    freshUser = await db.user.findUnique({
      where: { id: user.id },
      select: {
        id: true,
        username: true,
        fullName: true,
        role: true,
        ownerId: true,
        language: true,
        avatar: true,
        isAgent: true,
        isTechnician: true,
        owner: {
          select: {
            username: true
          }
        }
      },
    });
  }

  if (!freshUser) return unauthorizedResponse();

  let suffix = '';
  if (freshUser.role === 'admin' || freshUser.role === 'superadmin') {
    suffix = `@${freshUser.username}`;
  } else if (freshUser.owner) {
    suffix = `@${freshUser.owner.username}`;
  }
  freshUser.suffix = suffix;

  const { normalizeUserRole } = await import("@/lib/roles");
  Object.assign(freshUser, normalizeUserRole(freshUser)); // sales/staff lama -> Teknisi

  const { signToken } = await import("@/lib/security");
  // Pertahankan masa kedaluwarsa asli token agar sesi tidak diperpanjang tanpa batas selamanya
  const originalExp = user.exp ? user.exp : undefined;
  const token = await signToken({
    purpose: 'session',
    pv: user.pv, // pertahankan sidik jari password agar token tetap bisa dicabut
    username: freshUser.username,
    pppoeUsername: freshUser.pppoeUsername,
    fullName: freshUser.fullName,
    role: freshUser.role,
    id: freshUser.id,
    ownerId: freshUser.ownerId,
    language: freshUser.language,
    avatar: freshUser.avatar,
    suffix: freshUser.suffix,
    isAgent: freshUser.isAgent,
    isTechnician: freshUser.isTechnician,
    ...(originalExp ? { exp: originalExp } : {})
  });

  return NextResponse.json({ user: freshUser, token });
}
