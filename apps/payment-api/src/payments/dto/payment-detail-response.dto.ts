export class PaymentDetailResponseDto {
    paymentId: string;
    countryCode: string;
    amountMinor: number;
    currency: string;
    status: string;
    steps: {
      fraud: string;
      ledger: string;
      notify: string;
    };
    createdAt: Date;
    updatedAt: Date;
  }