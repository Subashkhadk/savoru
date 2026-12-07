import random
from rest_framework import generics, permissions
from rest_framework.response import Response
from .models import KujiCampaign, Prize, UserDraw
from .serializers import UserDrawSerializer

class KujiDrawView(generics.CreateAPIView):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = UserDrawSerializer

    def post(self, request, campaign_id):
        campaign = KujiCampaign.objects.get(id=campaign_id)
        prizes = list(campaign.prizes.all())
        
        # Fair drawing logic
        weights = [p.probability for p in prizes]
        won_prize = random.choices(prizes, weights=weights, k=1)[0]
        
        draw = UserDraw.objects.create(user=request.user, campaign=campaign, prize=won_prize)
        return Response(UserDrawSerializer(draw).data)
