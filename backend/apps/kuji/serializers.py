from rest_framework import serializers
from .models import Prize, UserDraw

class PrizeSerializer(serializers.ModelSerializer):
    class Meta:
        model = Prize
        fields = ['id', 'name', 'rarity']

class UserDrawSerializer(serializers.ModelSerializer):
    prize = PrizeSerializer(read_only=True)
    class Meta:
        model = UserDraw
        fields = ['id', 'prize', 'drawn_at']
