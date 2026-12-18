import {
  DEMO_SCHEMA_VERSION,
  DEMO_USER_DISPLAY_NAME,
  DEMO_USER_ID,
  type DemoStoreState,
} from "./types";

const USER_ALI_ID = "00000000-0000-4000-8000-000000000002";
const USER_SARA_ID = "00000000-0000-4000-8000-000000000003";
const USER_USMAN_GUEST_ID = "00000000-0000-4000-8000-000000000004";
const USER_HAMZA_ID = "00000000-0000-4000-8000-000000000005";
const USER_BILAL_ID = "00000000-0000-4000-8000-000000000006";
const USER_AYESHA_ID = "00000000-0000-4000-8000-000000000007";

export const DEMO_GROUP_MURREE_ID = "10000000-0000-4000-8000-000000000001";
export const DEMO_GROUP_HOSTEL_ID = "10000000-0000-4000-8000-000000000002";
export const DEMO_GROUP_CHAI_ID = "10000000-0000-4000-8000-000000000003";

export function createDemoSeedState(): DemoStoreState {
  return {
    version: DEMO_SCHEMA_VERSION,
    users: {
      [DEMO_USER_ID]: {
        id: DEMO_USER_ID,
        fullName: DEMO_USER_DISPLAY_NAME,
        isGuest: false,
      },
      [USER_ALI_ID]: {
        id: USER_ALI_ID,
        fullName: "Ali Raza",
        isGuest: false,
      },
      [USER_SARA_ID]: {
        id: USER_SARA_ID,
        fullName: "Sara Khan",
        isGuest: false,
      },
      [USER_USMAN_GUEST_ID]: {
        id: USER_USMAN_GUEST_ID,
        fullName: "Usman Tariq",
        isGuest: true,
      },
      [USER_HAMZA_ID]: {
        id: USER_HAMZA_ID,
        fullName: "Hamza Ahmed",
        isGuest: false,
      },
      [USER_BILAL_ID]: {
        id: USER_BILAL_ID,
        fullName: "Bilal Sheikh",
        isGuest: false,
      },
      [USER_AYESHA_ID]: {
        id: USER_AYESHA_ID,
        fullName: "Ayesha Malik",
        isGuest: false,
      },
    },
    groups: [
      {
        id: DEMO_GROUP_MURREE_ID,
        name: "Murree Trip 2026",
        description: "Weekend cabin, fuel & Mall Road dinners",
        inviteToken: "demo_murree_invite_preview_only",
        pinOrder: 1,
        createdAt: "2026-11-18T10:00:00.000Z",
        members: [
          {
            userId: DEMO_USER_ID,
            role: "owner",
            joinedAt: "2026-11-18T10:00:00.000Z",
            leftAt: null,
          },
          {
            userId: USER_ALI_ID,
            role: "member",
            joinedAt: "2026-11-18T10:15:00.000Z",
            leftAt: null,
          },
          {
            userId: USER_SARA_ID,
            role: "member",
            joinedAt: "2026-11-18T10:20:00.000Z",
            leftAt: null,
          },
          {
            userId: USER_USMAN_GUEST_ID,
            role: "member",
            joinedAt: "2026-11-18T10:30:00.000Z",
            leftAt: null,
          },
        ],
        expenses: [
          {
            id: "20000000-0000-4000-8000-000000000001",
            groupId: DEMO_GROUP_MURREE_ID,
            description: "Ayubia Wooden Cabin (2 Nights)",
            amountPaisa: 1_800_000, // PKR 18,000.00
            category: "rent",
            expenseDate: "2026-11-20",
            paidBy: DEMO_USER_ID,
            splitType: "equal",
            createdBy: DEMO_USER_ID,
            updatedBy: null,
            createdAt: "2026-11-20T14:00:00.000Z",
            updatedAt: "2026-11-20T14:00:00.000Z",
            deletedAt: null,
            deletedBy: null,
            splits: [
              { userId: DEMO_USER_ID, amountPaisa: 450_000 },
              { userId: USER_ALI_ID, amountPaisa: 450_000 },
              { userId: USER_SARA_ID, amountPaisa: 450_000 },
              { userId: USER_USMAN_GUEST_ID, amountPaisa: 450_000 },
            ],
          },
          {
            id: "20000000-0000-4000-8000-000000000002",
            groupId: DEMO_GROUP_MURREE_ID,
            description: "Highway Fuel & M-2 Toll",
            amountPaisa: 480_000, // PKR 4,800.00
            category: "transport",
            expenseDate: "2026-11-20",
            paidBy: USER_ALI_ID,
            splitType: "equal",
            createdBy: USER_ALI_ID,
            updatedBy: null,
            createdAt: "2026-11-20T18:30:00.000Z",
            updatedAt: "2026-11-20T18:30:00.000Z",
            deletedAt: null,
            deletedBy: null,
            splits: [
              { userId: DEMO_USER_ID, amountPaisa: 120_000 },
              { userId: USER_ALI_ID, amountPaisa: 120_000 },
              { userId: USER_SARA_ID, amountPaisa: 120_000 },
              { userId: USER_USMAN_GUEST_ID, amountPaisa: 120_000 },
            ],
          },
          {
            id: "20000000-0000-4000-8000-000000000003",
            groupId: DEMO_GROUP_MURREE_ID,
            description: "Mall Road BBQ Dinner",
            amountPaisa: 360_000, // PKR 3,600.00 (custom exact split)
            category: "food",
            expenseDate: "2026-11-21",
            paidBy: USER_SARA_ID,
            splitType: "exact",
            createdBy: USER_SARA_ID,
            updatedBy: null,
            createdAt: "2026-11-21T16:15:00.000Z",
            updatedAt: "2026-11-21T16:15:00.000Z",
            deletedAt: null,
            deletedBy: null,
            splits: [
              { userId: DEMO_USER_ID, amountPaisa: 100_000 },
              { userId: USER_ALI_ID, amountPaisa: 100_000 },
              { userId: USER_SARA_ID, amountPaisa: 80_000 },
              { userId: USER_USMAN_GUEST_ID, amountPaisa: 80_000 },
            ],
          },
          {
            id: "20000000-0000-4000-8000-000000000004",
            groupId: DEMO_GROUP_MURREE_ID,
            description: "Duplicate Coffee Receipt",
            amountPaisa: 90_000, // PKR 900.00 (soft-deleted for recovery demo)
            category: "food",
            expenseDate: "2026-11-21",
            paidBy: DEMO_USER_ID,
            splitType: "equal",
            createdBy: DEMO_USER_ID,
            updatedBy: null,
            createdAt: "2026-11-21T12:00:00.000Z",
            updatedAt: "2026-11-21T12:05:00.000Z",
            deletedAt: "2026-11-21T12:05:00.000Z",
            deletedBy: DEMO_USER_ID,
            splits: [
              { userId: DEMO_USER_ID, amountPaisa: 30_000 },
              { userId: USER_ALI_ID, amountPaisa: 30_000 },
              { userId: USER_SARA_ID, amountPaisa: 30_000 },
            ],
          },
        ],
        settlements: [
          {
            id: "30000000-0000-4000-8000-000000000001",
            groupId: DEMO_GROUP_MURREE_ID,
            paidBy: USER_SARA_ID,
            paidTo: DEMO_USER_ID,
            amountPaisa: 250_000, // PKR 2,500.00
            settledDate: "2026-11-22",
            note: "Raast transfer for cabin share",
            createdBy: USER_SARA_ID,
            createdAt: "2026-11-22T09:30:00.000Z",
            deletedAt: null,
            deletedBy: null,
          },
        ],
      },
      {
        id: DEMO_GROUP_HOSTEL_ID,
        name: "Hostel Room 4B",
        description: "Monthly internet, electricity & shared groceries",
        inviteToken: "demo_hostel_invite_preview_only",
        pinOrder: null,
        createdAt: "2026-11-10T08:00:00.000Z",
        members: [
          {
            userId: DEMO_USER_ID,
            role: "owner",
            joinedAt: "2026-11-10T08:00:00.000Z",
            leftAt: null,
          },
          {
            userId: USER_HAMZA_ID,
            role: "member",
            joinedAt: "2026-11-10T08:05:00.000Z",
            leftAt: null,
          },
          {
            userId: USER_BILAL_ID,
            role: "member",
            joinedAt: "2026-11-10T08:10:00.000Z",
            leftAt: null,
          },
        ],
        expenses: [
          {
            id: "20000000-0000-4000-8000-000000000011",
            groupId: DEMO_GROUP_HOSTEL_ID,
            description: "WAPDA Electricity & Fiber Internet",
            amountPaisa: 1_200_000, // PKR 12,000.00
            category: "utilities",
            expenseDate: "2026-11-15",
            paidBy: USER_HAMZA_ID,
            splitType: "equal",
            createdBy: USER_HAMZA_ID,
            updatedBy: null,
            createdAt: "2026-11-15T11:00:00.000Z",
            updatedAt: "2026-11-15T11:00:00.000Z",
            deletedAt: null,
            deletedBy: null,
            splits: [
              { userId: DEMO_USER_ID, amountPaisa: 400_000 },
              { userId: USER_HAMZA_ID, amountPaisa: 400_000 },
              { userId: USER_BILAL_ID, amountPaisa: 400_000 },
            ],
          },
          {
            id: "20000000-0000-4000-8000-000000000012",
            groupId: DEMO_GROUP_HOSTEL_ID,
            description: "Weekly Groceries & Water Bottles",
            amountPaisa: 450_000, // PKR 4,500.00
            category: "food",
            expenseDate: "2026-11-19",
            paidBy: DEMO_USER_ID,
            splitType: "equal",
            createdBy: DEMO_USER_ID,
            updatedBy: null,
            createdAt: "2026-11-19T13:20:00.000Z",
            updatedAt: "2026-11-19T13:20:00.000Z",
            deletedAt: null,
            deletedBy: null,
            splits: [
              { userId: DEMO_USER_ID, amountPaisa: 150_000 },
              { userId: USER_HAMZA_ID, amountPaisa: 150_000 },
              { userId: USER_BILAL_ID, amountPaisa: 150_000 },
            ],
          },
        ],
        settlements: [],
      },
      {
        id: DEMO_GROUP_CHAI_ID,
        name: "Friday Chai Crew",
        description: "Settled office chai & samosa ledger",
        inviteToken: "demo_chai_invite_preview_only",
        pinOrder: null,
        createdAt: "2026-11-05T11:00:00.000Z",
        members: [
          {
            userId: DEMO_USER_ID,
            role: "owner",
            joinedAt: "2026-11-05T11:00:00.000Z",
            leftAt: null,
          },
          {
            userId: USER_AYESHA_ID,
            role: "member",
            joinedAt: "2026-11-05T11:05:00.000Z",
            leftAt: null,
          },
        ],
        expenses: [
          {
            id: "20000000-0000-4000-8000-000000000021",
            groupId: DEMO_GROUP_CHAI_ID,
            description: "Chai, Paratha & Samosas",
            amountPaisa: 120_000, // PKR 1,200.00
            category: "food",
            expenseDate: "2026-11-06",
            paidBy: DEMO_USER_ID,
            splitType: "equal",
            createdBy: DEMO_USER_ID,
            updatedBy: null,
            createdAt: "2026-11-06T12:00:00.000Z",
            updatedAt: "2026-11-06T12:00:00.000Z",
            deletedAt: null,
            deletedBy: null,
            splits: [
              { userId: DEMO_USER_ID, amountPaisa: 60_000 },
              { userId: USER_AYESHA_ID, amountPaisa: 60_000 },
            ],
          },
        ],
        settlements: [
          {
            id: "30000000-0000-4000-8000-000000000021",
            groupId: DEMO_GROUP_CHAI_ID,
            paidBy: USER_AYESHA_ID,
            paidTo: DEMO_USER_ID,
            amountPaisa: 60_000, // PKR 600.00
            settledDate: "2026-11-07",
            note: "SadaPay",
            createdBy: USER_AYESHA_ID,
            createdAt: "2026-11-07T10:00:00.000Z",
            deletedAt: null,
            deletedBy: null,
          },
        ],
      },
    ],
  };
}

