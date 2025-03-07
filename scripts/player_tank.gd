extends CharacterBody3D

class_name PlayerTank

# 坦克属性
var speed: float = 5.0
var health: int = 1
var damage: int = 1
var fire_rate: float = 0.5
var can_fire: bool = true
var fire_cooldown: float = 0.0

# 坦克状态
var is_invincible: bool = false
var invincibility_timer: float = 0.0
var invincibility_duration: float = 3.0
var current_direction: Vector3 = Vector3.FORWARD

# 节点引用
@onready var turret = $Model/Turret
@onready var shoot_point = $Model/Turret/Barrel/ShootPoint

# 预加载资源
var bullet_scene = preload("res://scenes/bullet.tscn")

# 信号
signal player_hit
signal player_destroyed
signal player_shoot

func _ready():
	# 初始化坦克属性
	_load_tank_properties()
	
	# 初始化无敌状态（生成时短暂无敌）
	_set_invincibility(true, 3.0)

# 加载坦克属性
func _load_tank_properties() -> void:
	if has_meta("speed"):
		speed = get_meta("speed")
	if has_meta("health"):
		health = get_meta("health")
	if has_meta("damage"):
		damage = get_meta("damage")
	if has_meta("fire_rate"):
		fire_rate = get_meta("fire_rate")

# 处理输入和移动
func _physics_process(delta: float) -> void:
	# 处理无敌状态计时
	if is_invincible:
		invincibility_timer -= delta
		if invincibility_timer <= 0:
			_set_invincibility(false)
	
	# 处理射击冷却
	if !can_fire:
		fire_cooldown -= delta
		if fire_cooldown <= 0:
			can_fire = true
	
	# 获取输入方向
	var input_dir = Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")
	var direction = Vector3(input_dir.x, 0, input_dir.y).normalized()
	
	# 如果有输入，更新朝向
	if direction != Vector3.ZERO:
		current_direction = direction
		
		# 根据移动方向旋转坦克
		var target_rotation = Vector3.FORWARD.signed_angle_to(current_direction, Vector3.UP)
		rotation.y = target_rotation
	
	# 设置速度
	velocity = current_direction * speed
	
	# 移动坦克
	move_and_slide()
	
	# 处理射击
	if Input.is_action_just_pressed("ui_select") and can_fire:
		shoot()

# 射击
func shoot() -> void:
	# 设置射击冷却
	can_fire = false
	fire_cooldown = fire_rate
	
	# 创建子弹
	var bullet = bullet_scene.instantiate()
	
	# 设置子弹方向和伤害
	bullet.direction = current_direction
	bullet.damage = damage
	bullet.source = self
	
	# 将子弹添加到场景
	get_parent().add_child(bullet)
	
	# 设置位置 - 在添加到场景树后设置
	var shoot_point = $Model/Turret/Barrel/ShootPoint
	if shoot_point:
		bullet.position = shoot_point.global_position - get_parent().global_position
	
	# 发射信号
	emit_signal("player_shoot")

# 受到伤害
func take_damage(amount: int) -> void:
	# 如果处于无敌状态，不受伤害
	if is_invincible:
		return
	
	health -= amount
	
	# 发射信号
	emit_signal("player_hit")
	
	# 检查是否摧毁
	if health <= 0:
		destroy()
	else:
		# 受伤后短暂无敌
		_set_invincibility(true, 1.5)

# 摧毁坦克
func destroy() -> void:
	# 发射信号
	emit_signal("player_destroyed")
	
	# 播放爆炸效果
	_play_explosion()
	
	# 延迟移除
	await get_tree().create_timer(0.5).timeout
	queue_free()

# 播放爆炸效果
func _play_explosion() -> void:
	# 这里将添加爆炸效果
	pass

# 设置无敌状态
func _set_invincibility(value: bool, duration: float = 0.0) -> void:
	is_invincible = value
	
	if is_invincible:
		invincibility_timer = duration
		# 添加无敌视觉效果
		_toggle_invincibility_effect(true)
	else:
		# 移除无敌视觉效果
		_toggle_invincibility_effect(false)

# 切换无敌视觉效果
func _toggle_invincibility_effect(enable: bool) -> void:
	# 这里将添加无敌状态的视觉效果
	if enable:
		# 创建闪烁效果
		var tween = create_tween()
		tween.set_loops()
		tween.tween_property($Model, "visible", false, 0.1)
		tween.tween_property($Model, "visible", true, 0.1)
	else:
		# 停止所有tween
		var tweens = get_tree().get_nodes_in_group("tweens")
		for tween in tweens:
			if tween.is_valid():
				tween.kill()
		
		# 确保模型可见
		$Model.visible = true

# 升级坦克
func upgrade() -> void:
	# 增加伤害
	damage += 1
	
	# 提高射速
	fire_rate = max(0.2, fire_rate - 0.1)
	
	# 这里可以添加升级视觉效果 