from django.contrib.auth.models import AbstractUser
from django.db import models

class CustomUser(AbstractUser):
    bio = models.TextField(blank=True, null=True)
    profile_photo = models.ImageField(upload_to='profiles/', blank=True, null=True)
    country_of_origin = models.CharField(max_length=100, blank=True, null=True)
    
    # Preferred cuisines as a comma-separated list or separate model
    preferred_cuisines = models.TextField(blank=True, null=True)

    def __str__(self):
        return self.username
