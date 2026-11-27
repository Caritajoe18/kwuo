use anchor_lang::prelude::*;

declare_id!("4QWAxdCV5Yn2Z3U3Acidubft46jnTdU1abab4vcdxxkc");

#[program]
pub mod voice_ledger {
    use super::*;

    pub fn initialize_business_identity(
        ctx: Context<InitializeBusinessIdentity>,
        name: String,
    ) -> Result<()> {
        require!(name.len() <= 64, ErrorCode::NameTooLong);

        let identity = &mut ctx.accounts.business_identity;
        identity.authority = ctx.accounts.authority.key();
        identity.name = name;
        identity.bump = ctx.bumps.business_identity;
        identity.created_at = Clock::get()?.unix_timestamp;
        Ok(())
    }
}

#[derive(Accounts)]
#[instruction(name: String)]
pub struct InitializeBusinessIdentity<'info> {
    #[account(
        init,
        payer = authority,
        space = 8 + 32 + 4 + 64 + 1 + 8,
        seeds = [b"business", authority.key().as_ref(), name.as_bytes()],
        bump
    )]
    pub business_identity: Account<'info, BusinessIdentity>,
    #[account(mut)]
    pub authority: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[account]
pub struct BusinessIdentity {
    pub authority: Pubkey,
    pub name: String,
    pub bump: u8,
    pub created_at: i64,
}

#[error_code]
pub enum ErrorCode {
    #[msg("Business name is too long")]
    NameTooLong,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn business_identity_pda_is_stable() {
        let authority = Pubkey::new_unique();
        let name = b"Ada's Mini Mart";
        let first = Pubkey::find_program_address(&[b"business", authority.as_ref(), name], &ID);
        let second = Pubkey::find_program_address(&[b"business", authority.as_ref(), name], &ID);
        assert_eq!(first.0, second.0);
        assert!(first.1 > 0);
    }
}
