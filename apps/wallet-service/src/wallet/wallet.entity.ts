import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
  VersionColumn,
} from 'typeorm';

@Entity('wallets')
export class WalletEntity {
  @PrimaryColumn('uuid')
  id!: string;

  @Column('bigint')
  balance!: string;

  @Column({ length: 3 })
  currency!: string; // ISO 4217

  @VersionColumn()
  version!: number;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
