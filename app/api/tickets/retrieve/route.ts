import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";

function buildPhoneVariants(rawPhone: string): string[] {
  const cleaned = rawPhone.replace(/[\s\-()]+/g, "").trim();
  const digitsOnly = cleaned.replace(/^\+/, "");

  const variants = new Set<string>();
  if (cleaned) variants.add(cleaned);
  if (digitsOnly) variants.add(digitsOnly);

  if (digitsOnly.startsWith("0") && digitsOnly.length === 10) {
    const withoutZero = digitsOnly.slice(1);
    variants.add(`254${withoutZero}`);
    variants.add(`+254${withoutZero}`);
  } else if (digitsOnly.startsWith("254") && digitsOnly.length === 12) {
    const localZero = `0${digitsOnly.slice(3)}`;
    variants.add(localZero);
    variants.add(`+${digitsOnly}`);
  } else if (
    (digitsOnly.startsWith("7") || digitsOnly.startsWith("1")) &&
    digitsOnly.length === 9
  ) {
    variants.add(`254${digitsOnly}`);
    variants.add(`+254${digitsOnly}`);
    variants.add(`0${digitsOnly}`);
  }

  return Array.from(variants);
}

function formatDisplayCode(ticketType: string, checkoutRequestId: string): string {
  const lower = ticketType.toLowerCase();
  const prefix = lower.includes("royal")
    ? "TKT-RYL"
    : lower.includes("support")
      ? "TKT-SUP"
      : lower.includes("omni")
        ? "TKT-OMN"
        : "TKT-CRN";

  const alphanumeric = checkoutRequestId.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  const suffix = alphanumeric.slice(-6) || "JMA26";
  return `${prefix}-${suffix}`;
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const rawPhone = typeof body?.phone === "string" ? body.phone.trim() : "";

    if (!rawPhone) {
      return NextResponse.json(
        { success: false, error: "Please enter the M-Pesa phone number used to pay." },
        { status: 400 }
      );
    }

    const phoneVariants = buildPhoneVariants(rawPhone);

    const paidOrders = await prisma.ticketOrder.findMany({
      where: {
        status: "PAID",
        phoneNumber: {
          in: phoneVariants,
        },
      },
    });

    if (!paidOrders || paidOrders.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error:
            "No confirmed paid ticket was found for this phone number. Double-check the M-Pesa number used during checkout.",
        },
        { status: 404 }
      );
    }

    const tickets = paidOrders.map((order) => ({
      checkoutRequestId: order.checkoutRequestId,
      displayCode: formatDisplayCode(order.ticketType, order.checkoutRequestId),
      ticketType: order.ticketType,
      amount: order.amount,
      quantity: order.quantity,
      phoneNumber: order.phoneNumber,
      status: order.status,
    }));

    return NextResponse.json({
      success: true,
      tickets,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Failed to retrieve tickets.";
    console.error("Ticket Retrieve Error:", message);
    return NextResponse.json(
      { success: false, error: "Server error while searching for your ticket." },
      { status: 500 }
    );
  }
}