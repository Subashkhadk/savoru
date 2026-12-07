from django.db import models
from django.conf import settings

class KujiCampaign(models.Model):
    name = models.CharField(max_length=255)
    is_active = models.BooleanField(default=True)

class Prize(models.Model):
    campaign = models.ForeignKey(KujiCampaign, on_delete=models.CASCADE, related_name='prizes')
    name = models.CharField(max_length=255)
    rarity = models.CharField(max_length=50) # S, A, B, C, D
    probability = models.FloatField() # e.g. 0.05 for 5%

class UserDraw(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    campaign = models.ForeignKey(KujiCampaign, on_delete=models.CASCADE)
    prize = models.ForeignKey(Prize, on_delete=models.CASCADE)
    drawn_at = models.DateTimeField(auto_now_add=True)
