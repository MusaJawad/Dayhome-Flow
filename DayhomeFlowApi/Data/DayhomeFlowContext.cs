using DayhomeFlowApi.Models;
using Microsoft.EntityFrameworkCore;

namespace DayhomeFlowApi.Data;

public class DayhomeFlowContext : DbContext
{
    public DayhomeFlowContext(DbContextOptions<DayhomeFlowContext> options)
        : base(options)
    {
    }

    public DbSet<User> Users => Set<User>();
    public DbSet<ProviderProfile> ProviderProfiles => Set<ProviderProfile>();
    public DbSet<Child> Children => Set<Child>();
    public DbSet<AttendanceRecord> AttendanceRecords => Set<AttendanceRecord>();
    public DbSet<Invoice> Invoices => Set<Invoice>();
    public DbSet<PasswordResetToken> PasswordResetTokens => Set<PasswordResetToken>();
    public DbSet<ScanRun> ScanRuns => Set<ScanRun>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<PasswordResetToken>()
            .HasIndex(token => token.TokenHash)
            .IsUnique();

        modelBuilder.Entity<ScanRun>().HasIndex(run => run.CreatedAt);
    }
}