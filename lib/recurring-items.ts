export type RecurringItemKind = "fixed" | "subscription";
export type RecurringPaymentAccount = "otp" | "nlb";

export interface RecurringItem {
  id: string;
  name: string;
  amount: number;
  kind: RecurringItemKind;
  paid: boolean;
}
