<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('store_banners', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->string('title', 80)->nullable();
            $t->string('highlight', 40)->nullable();
            $t->string('subtitle', 160)->nullable();
            $t->string('button_label', 30)->nullable();
            $t->string('link', 200)->nullable();
            $t->string('image_path');
            $t->string('mobile_image_path')->nullable();
            $t->unsignedSmallInteger('position')->default(0);
            $t->boolean('active')->default(true);
            $t->timestamp('starts_at')->nullable();
            $t->timestamp('ends_at')->nullable();
            $t->timestamps();
            $t->index(['user_id', 'active', 'position']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('store_banners');
    }
};
