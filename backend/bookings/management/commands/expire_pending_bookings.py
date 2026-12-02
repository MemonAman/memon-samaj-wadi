"""Management command to expire stale pending booking requests."""

from django.core.management.base import BaseCommand
from bookings.services import expire_stale_pending_bookings


class Command(BaseCommand):
    help = "Expires PENDING bookings whose pending_expires_at deadline has passed."

    def handle(self, *args, **options):
        count = expire_stale_pending_bookings()
        self.stdout.write(
            self.style.SUCCESS(f"Expired {count} stale pending booking(s).")
        )
