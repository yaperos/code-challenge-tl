import {
  Entity, Column, PrimaryColumn, VersionColumn, UpdateDateColumn,
} from 'typeorm';

export enum WalletStatus {
  ACTIVE = 'ACTIVE',
  BLOCKED = 'BLOCKED',
  SUSPENDED = 'SUSPENDED',
}

@Entity('wallets')
export class WalletEntity {
  @PrimaryColumn('uuid')
  id!: string;

  @Column({ name: 'owner_id', type: 'varchar', length: 100 })
  ownerId!: string;

  @Column({ name: 'balance_cents', type: 'numeric', precision: 20, scale: 0, default: '0' })
  balanceCents!: string;

  @Column({ name: 'blocked_cents', type: 'numeric', precision: 20, scale: 0, default: '0' })
  blockedCents!: string;

  @Column({ type: 'char', length: 3 })
  currency!: string;

  @Column({ type: 'char', length: 2 })
  country!: string;

  @Column({ type: 'varchar', length: 20, default: WalletStatus.ACTIVE })
  status!: WalletStatus;

  @VersionColumn()
  version!: number;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  availableBalance(): bigint {
    return BigInt(this.balanceCents) - BigInt(this.blockedCents);
  }

  canDebit(amountCents: bigint): boolean {
    return (
      this.status === WalletStatus.ACTIVE &&
      this.availableBalance() >= amountCents
    );
  }
}
