export default function globalSetup() {
  // Schema migrations and reference seeding are owned by Afaq-Database-service.
  console.log(
    '\n[Global Setup] Skipping local prisma db push (schema owned by Afaq-Database-service).',
  );
}
